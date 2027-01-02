import type {
  StaffAccount,
  StaffAccountEvent,
  StaffAccountInput,
  StaffAccountPatch,
  StaffAccounts,
} from '@ecomdy/contracts';
import { PARTNERS, STAFF_USERS, type PartnerDoc, type StaffUserDoc } from '@ecomdy/database';
import type { Keys } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { MongoServerError, ObjectId, type Db } from 'mongodb';
import { DomainError } from '../../shared/errors';
import type { Principal } from '../../shared/scope';
import type { AuditDocument, AuditService } from '../audit';

const ECOMDY = 'Ecomdy';

function accountFor(user: StaffUserDoc): StaffAccount {
  return {
    id: user._id.toHexString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    side: user.side,
    partnerId: user.partnerId?.toHexString() ?? null,
    isTeamLeader: user.isTeamLeader ?? false,
    status: !user.isActive ? 'LOCKED' : user.lastSignInAt ? 'ACTIVE' : 'INVITED',
    lastSignInAt: user.lastSignInAt?.toISOString() ?? null,
  };
}

const conflict = (message: string) => new DomainError('CONFLICT', message);

export function createStaffAccountsService(deps: {
  db: Db;
  redis: Redis;
  keys: Keys;
  now: () => Date;
  audit: AuditService;
}) {
  const users = deps.db.collection<StaffUserDoc>(STAFF_USERS);
  const partners = deps.db.collection<PartnerDoc>(PARTNERS);
  const logs = deps.db.collection<AuditDocument>('audit_logs');

  async function managerOf(principal: Principal): Promise<StaffUserDoc> {
    const actor =
      principal.type === 'STAFF'
        ? await users.findOne({ _id: new ObjectId(principal.agentId), isActive: true })
        : null;
    const allowed =
      actor?.side === 'ECOMDY' ? actor.role === 'ADMIN' : actor?.isTeamLeader === true;
    if (!actor || !allowed)
      throw new DomainError('FORBIDDEN', 'You are not allowed to manage accounts.');
    return actor;
  }

  async function companyName(partnerId: ObjectId | null): Promise<string> {
    if (!partnerId) return ECOMDY;
    return (await partners.findOne({ _id: partnerId }))?.name ?? 'Partner';
  }

  async function partnerByName(name: string): Promise<ObjectId> {
    const nameKey = name.toLowerCase();
    const partner = await partners.findOneAndUpdate(
      { nameKey },
      { $setOnInsert: { _id: new ObjectId(), name, nameKey, createdAt: deps.now() } },
      { upsert: true, returnDocument: 'after' },
    );
    if (!partner) throw new Error('Could not create the partner company.');
    return partner._id;
  }

  async function revokeSessions(agentId: string): Promise<void> {
    const index = deps.keys.agentSessions(agentId);
    const sessions = await deps.redis.smembers(index);
    await deps.redis.del(index, ...sessions);
  }

  async function record(
    actor: StaffUserDoc,
    target: StaffUserDoc,
    event: StaffAccountEvent['action'],
    requestId?: string,
  ): Promise<void> {
    await deps.audit.record({
      actor: { type: 'STAFF', id: actor._id.toHexString() },
      action: `account.${event.toLowerCase()}`,
      entity: { type: 'staff_user', id: target._id.toHexString() },
      metadata: {
        event,
        actorName: actor.displayName,
        actorSide: actor.side,
        targetName: target.displayName,
        company: await companyName(target.partnerId),
        partnerId: target.partnerId?.toHexString() ?? null,
      },
      ...(requestId ? { requestId } : {}),
    });
  }

  async function replaceLeader(leader: StaffUserDoc): Promise<void> {
    const team = { side: leader.side, partnerId: leader.partnerId, _id: { $ne: leader._id } };
    const previous = await users.find({ ...team, isTeamLeader: true }).toArray();
    const partnerRole = leader.side === 'PARTNER';
    await users.updateMany(team, {
      $set: { isTeamLeader: false, ...(partnerRole ? { role: 'AGENT' as const } : {}) },
    });
    if (partnerRole) for (const user of previous) await revokeSessions(user._id.toHexString());
  }

  return {
    async list(principal: Principal): Promise<StaffAccounts> {
      const actor = await managerOf(principal);
      const own = actor.side === 'PARTNER' ? actor.partnerId : undefined;
      const [accounts, companies, events] = await Promise.all([
        users
          .find({ removedAt: null, ...(own ? { partnerId: own } : {}) })
          .sort({ createdAt: 1, _id: 1 })
          .limit(500)
          .toArray(),
        partners
          .find(own ? { _id: own } : {})
          .sort({ name: 1 })
          .limit(200)
          .toArray(),
        logs
          .find({
            'entity.type': 'staff_user',
            'metadata.event': { $exists: true },
            ...(own ? { 'metadata.partnerId': own.toHexString() } : {}),
          })
          .sort({ at: -1 })
          .limit(20)
          .toArray(),
      ]);
      return {
        accounts: accounts.map(accountFor),
        partners: companies.map((p) => ({ id: p._id.toHexString(), name: p.name })),
        history: events.map((entry) => ({
          id: entry._id,
          at: entry.at.toISOString(),
          action: entry.metadata!.event as StaffAccountEvent['action'],
          actorName: String(entry.metadata!.actorName),
          actorSide: entry.metadata!.actorSide as StaffAccountEvent['actorSide'],
          targetName: String(entry.metadata!.targetName),
          company: String(entry.metadata!.company),
        })),
        viewer: { id: actor._id.toHexString(), side: actor.side, canManage: true },
      };
    },

    async create(
      principal: Principal,
      input: StaffAccountInput,
      requestId?: string,
    ): Promise<StaffAccount> {
      const actor = await managerOf(principal);
      const side = actor.side === 'PARTNER' ? 'PARTNER' : input.side;
      let partnerId: ObjectId | null = null;
      if (side === 'PARTNER') {
        if (actor.side === 'PARTNER') partnerId = actor.partnerId;
        else if (input.partnerName) partnerId = await partnerByName(input.partnerName);
        else throw new DomainError('VALIDATION_FAILED', 'Enter the partner company.');
      }
      const existing = await users.findOne({ email: input.email });
      if (existing && !existing.removedAt)
        throw conflict('An account with this email already exists.');
      if (existing && actor.side === 'PARTNER' && !existing.partnerId?.equals(actor.partnerId!))
        throw conflict('This email cannot be used. Ask Ecomdy.');
      const now = deps.now();
      const first = !(await users.findOne({ side, partnerId, isTeamLeader: true }));
      const user: StaffUserDoc = {
        _id: existing?._id ?? new ObjectId(),
        email: input.email,
        displayName: input.displayName,
        side,
        role: side === 'PARTNER' ? (first ? 'ADMIN' : 'AGENT') : input.role,
        partnerId,
        isTeamLeader: first && (side === 'PARTNER' || input.role === 'ADMIN'),
        isActive: true,
        removedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      try {
        if (existing) await users.replaceOne({ _id: existing._id }, user);
        else await users.insertOne(user);
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          throw conflict('An account with this email already exists.');
        throw error;
      }
      await record(actor, user, 'CREATED', requestId);
      return accountFor(user);
    },

    async update(
      principal: Principal,
      id: string,
      patch: StaffAccountPatch,
      requestId?: string,
    ): Promise<StaffAccount> {
      const actor = await managerOf(principal);
      const current = await users.findOne({ _id: new ObjectId(id), removedAt: null });
      if (!current || (actor.side === 'PARTNER' && !current.partnerId?.equals(actor.partnerId!)))
        throw new DomainError('NOT_FOUND', 'Account not found.');
      const self = actor._id.equals(current._id);
      const leader = current.isTeamLeader === true;
      const newRole = patch.role && patch.role !== current.role ? patch.role : null;
      if (newRole && (actor.side !== 'ECOMDY' || current.side !== 'ECOMDY' || self))
        throw new DomainError('FORBIDDEN', 'You cannot change this role.');
      if ((patch.locked || patch.removed) && (self || leader))
        throw conflict('Choose another team leader first. You cannot turn off your own account.');
      if (patch.isTeamLeader === false && leader)
        throw conflict('Give the team leader job to another person instead.');
      const makeLeader = patch.isTeamLeader === true && !leader;
      if (makeLeader && (!current.isActive || (actor.side === 'PARTNER' && !current.lastSignInAt)))
        throw conflict('The team leader must be an active person.');

      const updated = await users.findOneAndUpdate(
        { _id: current._id },
        {
          $set: {
            displayName: patch.displayName ?? current.displayName,
            role: makeLeader && current.side === 'PARTNER' ? 'ADMIN' : (newRole ?? current.role),
            isTeamLeader: makeLeader || leader,
            isActive: patch.removed
              ? false
              : patch.locked === undefined
                ? current.isActive
                : !patch.locked,
            removedAt: patch.removed ? deps.now() : null,
            updatedAt: deps.now(),
          },
        },
        { returnDocument: 'after' },
      );
      if (!updated) throw new DomainError('NOT_FOUND', 'Account not found.');
      if (makeLeader) await replaceLeader(updated);
      if (patch.locked || patch.removed || updated.role !== current.role) await revokeSessions(id);
      const event = patch.removed
        ? 'REMOVED'
        : patch.locked !== undefined
          ? patch.locked
            ? 'TURNED_OFF'
            : 'TURNED_ON'
          : makeLeader
            ? 'MADE_LEADER'
            : updated.displayName !== current.displayName
              ? 'RENAMED'
              : 'UPDATED';
      await record(actor, updated, event, requestId);
      return accountFor(updated);
    },
  };
}
