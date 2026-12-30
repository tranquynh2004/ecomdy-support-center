import { BOT_ANSWERS, type BotAnswerDoc } from '@ecomdy/database';
import type {
  PaginationQuery,
  StaffBotAnswerInput,
  StaffBotAnswerPatch,
} from '@ecomdy/contracts';
import type { ClientSession, Db, Filter, MongoClient } from 'mongodb';
import { ObjectId } from 'mongodb';
import { withTransaction } from '../../shared/transaction';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';
import { decodeUpdatedCursor } from '../../shared/cursor';
import type { BotAnswerRecord, BotAnswerRepository } from './domain';

function scopeFilter(scope: Scope): Filter<BotAnswerDoc> {
  if (scope.side === 'ECOMDY') return { partnerId: null };
  const partnerId = scope.partnerId;
  if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return {
    $or: [
      { partnerId: new ObjectId(partnerId) },
      { partnerId: null, technical: true, active: true },
    ],
  };
}

export function createMongoBotAnswerRepository(deps: {
  db: Db;
  mongo: MongoClient;
  audit: AuditService;
  outbox: OutboxService;
  now: () => Date;
}): BotAnswerRepository {
  const { db } = deps;
  const collection = db.collection<BotAnswerDoc>(BOT_ANSWERS);
  const ownScopeFilter = (scope: Scope): Filter<BotAnswerDoc> => {
    if (scope.side === 'ECOMDY') return { partnerId: null };
    const partnerId = scope.partnerId;
    if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
      throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
    return { partnerId: new ObjectId(partnerId) };
  };
  const toRecord = (doc: BotAnswerDoc): BotAnswerRecord => ({
    _id: doc._id,
    partnerId: doc.partnerId?.toHexString() ?? null,
    question: doc.question,
    alsoMatches: doc.alsoMatches,
    answer: doc.answer,
    articleIds: doc.articleIds,
    issueType: doc.issueType,
    active: doc.active,
    timesUsed: doc.timesUsed,
    updatedAt: doc.updatedAt,
    productId: doc.productId?.toHexString() ?? null,
    fromConversationId: doc.fromConversationId?.toHexString() ?? null,
    lastUsedAt: doc.lastUsedAt ?? null,
    technical: doc.technical,
  });
  const recordMutation = async (
    session: ClientSession,
    action: 'created' | 'updated' | 'deleted',
    id: ObjectId,
    scope: Scope,
    actorId: string,
    requestId?: string,
  ) => {
    await deps.audit.record(
      {
        actor: { type: 'STAFF', id: actorId },
        action: `bot_answer.${action}`,
        entity: { type: 'bot_answer', id: id.toHexString() },
        ...(requestId ? { requestId } : {}),
        metadata: { partnerId: scope.partnerId },
      },
      session,
    );
    await deps.outbox.enqueue(session, {
      type: `bot_answer.${action}`,
      payload: { botAnswerId: id.toHexString(), partnerId: scope.partnerId, actorId },
    });
  };
  return {
    async listPublicActive(): Promise<BotAnswerRecord[]> {
      const docs = await collection
        .find({ partnerId: null, technical: true, active: true })
        .sort({ updatedAt: -1, _id: 1 })
        .limit(500)
        .toArray();
      return docs.map(toRecord);
    },
    async recordPublicUse(id, at) {
      await collection.updateOne(
        { _id: id, partnerId: null, technical: true, active: true },
        { $inc: { timesUsed: 1 }, $set: { lastUsedAt: at } },
      );
    },
    async list(scope: Scope, query: PaginationQuery): Promise<BotAnswerRecord[]> {
      const filters: Filter<BotAnswerDoc>[] = [scopeFilter(scope)];
      const cursor = decodeUpdatedCursor(query.cursor);
      if (cursor) {
        filters.push({
          $or: [
            { updatedAt: { $lt: cursor.updatedAt } },
            { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } },
          ],
        });
      }
      const docs = await collection
        .find({ $and: filters })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .toArray();
      return docs.map(toRecord);
    },
    async create(scope, input: StaffBotAnswerInput, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const now = deps.now();
        const _id = new ObjectId();
        const doc: BotAnswerDoc = {
          _id,
          seedKey: null,
          partnerId: scope.partnerId ? new ObjectId(scope.partnerId) : null,
          productId: input.productId ? new ObjectId(input.productId) : null,
          question: input.question,
          alsoMatches: input.alsoMatches,
          answer: input.answer,
          articleIds: input.articleIds,
          issueType: input.issueType,
          active: true,
          timesUsed: 0,
          updatedAt: now,
          fromConversationId: input.fromConversationId
            ? new ObjectId(input.fromConversationId)
            : null,
          lastUsedAt: null,
          technical: input.technical,
        };
        await collection.insertOne(doc, { session });
        await recordMutation(session, 'created', _id, scope, actorId, requestId);
        return toRecord(doc);
      });
    },
    async update(scope, id, patch: StaffBotAnswerPatch, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const { productId, fromConversationId, ...fields } = patch;
        const set = {
          ...fields,
          ...(productId !== undefined
            ? { productId: productId ? new ObjectId(productId) : null }
            : {}),
          ...(fromConversationId !== undefined
            ? {
                fromConversationId: fromConversationId
                  ? new ObjectId(fromConversationId)
                  : null,
              }
            : {}),
          updatedAt: deps.now(),
        };
        const result = await collection.updateOne(
          { $and: [ownScopeFilter(scope), { _id: id }] },
          { $set: set },
          { session },
        );
        if (result.matchedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Bot answer not found.');
        const updated = await collection.findOne({ _id: id }, { session });
        if (!updated) throw new DomainError('INTERNAL_ERROR', 'Updated bot answer was not found.');
        await recordMutation(session, 'updated', id, scope, actorId, requestId);
        return toRecord(updated);
      });
    },
    async delete(scope, id, actorId, requestId) {
      await withTransaction(deps.mongo, async (session) => {
        const result = await collection.deleteOne(
          { $and: [ownScopeFilter(scope), { _id: id }] },
          { session },
        );
        if (result.deletedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Bot answer not found.');
        await recordMutation(session, 'deleted', id, scope, actorId, requestId);
      });
    },
  };
}
