import {
  TEAM_SETTINGS,
  URGENCY_RULES,
  type TeamSettingsDoc,
  type UrgencyRuleDoc,
} from '@ecomdy/database';
import type {
  PaginationQuery,
  StaffTeamSettingsPatch,
  StaffUrgencyRuleInput,
} from '@ecomdy/contracts';
import type { ClientSession, Db, Filter, MongoClient } from 'mongodb';
import { ObjectId } from 'mongodb';
import { DomainError } from '../../shared/errors';
import { decodeUpdatedCursor } from '../../shared/cursor';
import { withTransaction } from '../../shared/transaction';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';
import type { Scope } from '../../shared/scope';
import type { TeamSettingsRepository, UrgencyRuleRecord } from './domain';

function scopeFilter(scope: Scope): Filter<TeamSettingsDoc> {
  if (scope.side === 'ECOMDY') return { side: 'ECOMDY', partnerId: null };
  const partnerId = scope.partnerId;
  if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { side: 'PARTNER', partnerId: new ObjectId(partnerId) };
}

function ruleScopeFilter(scope: Scope): Filter<UrgencyRuleDoc> {
  if (scope.side === 'ECOMDY') return { partnerId: null };
  const partnerId = scope.partnerId;
  if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { partnerId: new ObjectId(partnerId) };
}

function toRuleRecord(doc: UrgencyRuleDoc): UrgencyRuleRecord {
  return {
    _id: doc._id,
    partnerId: doc.partnerId?.toHexString() ?? null,
    category: doc.category,
    text: doc.text,
    urgency: doc.urgency,
    examples: doc.examples,
    updatedAt: doc.updatedAt,
  };
}

export function createMongoTeamSettingsRepository(deps: {
  db: Db;
  mongo: MongoClient;
  audit: AuditService;
  outbox: OutboxService;
  now: () => Date;
}): TeamSettingsRepository {
  const settings = deps.db.collection<TeamSettingsDoc>(TEAM_SETTINGS);
  const rules = deps.db.collection<UrgencyRuleDoc>(URGENCY_RULES);

  const recordMutation = async (
    session: ClientSession,
    action: string,
    entity: { type: string; id: string },
    scope: Scope,
    actorId: string,
    requestId?: string,
  ) => {
    await deps.audit.record(
      {
        actor: { type: 'STAFF', id: actorId },
        action,
        entity,
        ...(requestId ? { requestId } : {}),
        metadata: { partnerId: scope.partnerId },
      },
      session,
    );
    await deps.outbox.enqueue(session, {
      type: action,
      payload: { ...entity, partnerId: scope.partnerId, actorId },
    });
  };

  return {
    async get(scope) {
      const doc = await settings.findOne(scopeFilter(scope));
      if (!doc) throw new DomainError('NOT_FOUND', 'Team settings are not initialized.');
      return {
        replyHours: doc.replyHours,
        rules: doc.rules,
        chatbot: doc.chatbot,
      };
    },
    async update(scope, patch: StaffTeamSettingsPatch, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const filter = scopeFilter(scope);
        const current = await settings.findOne(filter, { session });
        if (!current) throw new DomainError('NOT_FOUND', 'Team settings are not initialized.');
        const set: Partial<TeamSettingsDoc> = { updatedAt: deps.now() };
        if (patch.replyHours) set.replyHours = patch.replyHours;
        if (patch.rules) set.rules = patch.rules;
        if (patch.chatbot) set.chatbot = patch.chatbot;
        await settings.updateOne(filter, { $set: set }, { session });
        await recordMutation(
          session,
          'team_settings.updated',
          { type: 'team_settings', id: current._id.toHexString() },
          scope,
          actorId,
          requestId,
        );
        return {
          replyHours: patch.replyHours ?? current.replyHours,
          rules: patch.rules ?? current.rules,
          chatbot: patch.chatbot ?? current.chatbot,
        };
      });
    },
    async listUrgencyRules(scope, query: PaginationQuery) {
      const filters: Filter<UrgencyRuleDoc>[] = [ruleScopeFilter(scope)];
      const cursor = decodeUpdatedCursor(query.cursor);
      if (cursor) {
        filters.push({
          $or: [
            { updatedAt: { $lt: cursor.updatedAt } },
            { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } },
          ],
        });
      }
      const docs = await rules
        .find({ $and: filters })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .toArray();
      return docs.map(toRuleRecord);
    },
    async createUrgencyRule(scope, input: StaffUrgencyRuleInput, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const doc: UrgencyRuleDoc = {
          _id: new ObjectId(),
          seedKey: null,
          partnerId: scope.partnerId ? new ObjectId(scope.partnerId) : null,
          ...input,
          updatedAt: deps.now(),
        };
        await rules.insertOne(doc, { session });
        await recordMutation(
          session,
          'urgency_rule.created',
          { type: 'urgency_rule', id: doc._id.toHexString() },
          scope,
          actorId,
          requestId,
        );
        return toRuleRecord(doc);
      });
    },
    async updateUrgencyRule(scope, id, input, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const filter = { $and: [ruleScopeFilter(scope), { _id: id }] };
        const result = await rules.updateOne(
          filter,
          { $set: { ...input, updatedAt: deps.now() } },
          { session },
        );
        if (result.matchedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Urgency rule not found.');
        const updated = await rules.findOne({ _id: id }, { session });
        if (!updated)
          throw new DomainError('INTERNAL_ERROR', 'Updated urgency rule was not found.');
        await recordMutation(
          session,
          'urgency_rule.updated',
          { type: 'urgency_rule', id: id.toHexString() },
          scope,
          actorId,
          requestId,
        );
        return toRuleRecord(updated);
      });
    },
    async deleteUrgencyRule(scope, id, actorId, requestId) {
      await withTransaction(deps.mongo, async (session) => {
        const result = await rules.deleteOne(
          { $and: [ruleScopeFilter(scope), { _id: id }] },
          { session },
        );
        if (result.deletedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Urgency rule not found.');
        await recordMutation(
          session,
          'urgency_rule.deleted',
          { type: 'urgency_rule', id: id.toHexString() },
          scope,
          actorId,
          requestId,
        );
      });
    },
  };
}
