import type { HandledBy, StaffTeamMember } from '@ecomdy/contracts';
import { STAFF_USERS, type StaffUserDoc } from '@ecomdy/database';
import { ObjectId, type Db, type Filter } from 'mongodb';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';

export { createStaffAccountsService } from './accounts';
export { createIdentityAuthService } from './auth';

export type ReadResource =
  | { kind: 'conversation'; partnerId: string | null; handledBy: HandledBy }
  | { kind: 'staff-assignee'; side: 'ECOMDY' | 'PARTNER'; partnerId: string | null }
  | { kind: 'saved-reply'; partnerId: string | null }
  | { kind: 'bot-answer'; partnerId: string | null; technical: boolean; active: boolean }
  | { kind: 'urgency-rule'; partnerId: string | null }
  | { kind: 'team-settings'; partnerId: string | null }
  | { kind: 'appeal'; partnerId: string | null; blockedBy: 'ECOMDY' | 'PARTNER' }
  | { kind: 'common-issues'; partnerId: null };

export type Action =
  | 'READ'
  | 'REPLY'
  | 'ASSIGN'
  | 'CHANGE_URGENCY'
  | 'ADD_NOTE'
  | 'REQUEST_INFO'
  | 'ESCALATE'
  | 'SEND_BACK'
  | 'RESOLVE'
  | 'UNDO_RESOLVE'
  | 'DECIDE'
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE';

export function can(principal: Principal, action: Action, resource: ReadResource): boolean {
  if (principal.type !== 'STAFF') return false;

  if (resource.kind === 'appeal') {
    const ownerSide = resource.blockedBy === principal.side;
    const sameScope =
      principal.side === 'ECOMDY'
        ? resource.blockedBy === 'ECOMDY'
        : resource.partnerId === scopeOf(principal).partnerId;
    if (action === 'READ') return sameScope && ownerSide;
    return action === 'DECIDE' && sameScope && ownerSide && principal.role === 'ADMIN';
  }

  if (resource.kind === 'staff-assignee') {
    const sameTeam =
      resource.side === principal.side &&
      (principal.side === 'ECOMDY'
        ? resource.partnerId === null
        : principal.partnerId !== null &&
          resource.partnerId === principal.partnerId &&
          /^[a-f0-9]{24}$/.test(principal.partnerId));
    return sameTeam && (action === 'READ' || (action === 'ASSIGN' && principal.role === 'ADMIN'));
  }

  if (resource.kind !== 'conversation') {
    const sameScope = resource.partnerId === scopeOf(principal).partnerId;
    if (action === 'READ') {
      if (sameScope) return true;
      return (
        principal.side === 'PARTNER' &&
        resource.kind === 'bot-answer' &&
        resource.partnerId === null &&
        resource.technical &&
        resource.active
      );
    }
    return (
      sameScope &&
      principal.role === 'ADMIN' &&
      (action === 'CREATE' || action === 'UPDATE' || action === 'DELETE') &&
      !(resource.kind === 'bot-answer' && resource.technical && principal.side !== 'ECOMDY')
    );
  }

  const canRead =
    principal.side === 'PARTNER'
      ? /^[a-f0-9]{24}$/.test(principal.partnerId ?? '') &&
        resource.partnerId === principal.partnerId
      : resource.partnerId === null || resource.handledBy === 'ECOMDY';
  if (action === 'READ') return canRead;
  if (action === 'ADD_NOTE') return canRead;
  if (action === 'ESCALATE')
    return (
      principal.side === 'PARTNER' &&
      canRead &&
      resource.handledBy === 'PARTNER' &&
      /^[a-f0-9]{24}$/.test(principal.partnerId ?? '')
    );
  if (action === 'SEND_BACK')
    return principal.side === 'ECOMDY' && resource.partnerId !== null && canRead;

  const handles =
    principal.side === 'PARTNER'
      ? resource.partnerId === principal.partnerId && resource.handledBy === 'PARTNER'
      : canRead && resource.handledBy === 'ECOMDY';
  if (!handles) return false;
  if (action === 'ASSIGN') return principal.role === 'ADMIN';
  return (
    action === 'REPLY' ||
    action === 'CHANGE_URGENCY' ||
    action === 'REQUEST_INFO' ||
    action === 'RESOLVE' ||
    action === 'UNDO_RESOLVE'
  );
}

export function createStaffDirectoryService(db: Db) {
  const users = db.collection<StaffUserDoc>(STAFF_USERS);
  return {
    async list(
      principal: Principal,
      options: { includePartners?: boolean } = {},
    ): Promise<StaffTeamMember[]> {
      if (principal.type !== 'STAFF') throw new DomainError('FORBIDDEN', 'Not allowed.');
      const scope = scopeOf(principal);
      if (
        !can(principal, 'READ', {
          kind: 'staff-assignee',
          side: scope.side,
          partnerId: scope.partnerId,
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to read the team.');

      let filter: Filter<StaffUserDoc>;
      if (scope.side === 'ECOMDY') {
        const own = { side: 'ECOMDY' as const, partnerId: null, isActive: true };
        filter = options.includePartners ? { $or: [own, { side: 'PARTNER' }] } : own;
      } else if (scope.partnerId && /^[a-f0-9]{24}$/.test(scope.partnerId)) {
        filter = {
          side: 'PARTNER',
          partnerId: new ObjectId(scope.partnerId),
          isActive: true,
        };
      } else {
        throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
      }

      const members = await users.find(filter).sort({ displayName: 1 }).limit(500).toArray();
      return members.map((member) => ({
        id: member._id.toHexString(),
        email: member.email,
        displayName: member.displayName,
        role: member.role,
        side: member.side,
        partnerId: member.partnerId?.toHexString() ?? null,
      }));
    },
  };
}
