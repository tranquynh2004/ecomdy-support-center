import { SAVED_REPLIES, type SavedReplyDoc } from '@ecomdy/database';
import type { PaginationQuery, StaffSavedReplyInput } from '@ecomdy/contracts';
import type { ClientSession, Db, Filter, MongoClient } from 'mongodb';
import { ObjectId } from 'mongodb';
import { withTransaction } from '../../shared/transaction';
import { DomainError } from '../../shared/errors';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';
import type { Scope } from '../../shared/scope';
import { decodeUpdatedCursor } from '../../shared/cursor';
import type { SavedReplyRecord, SavedReplyRepository } from './domain';

function scopeFilter(scope: Scope): Filter<SavedReplyDoc> {
  if (scope.side === 'ECOMDY') return { partnerId: null };
  const partnerId = scope.partnerId;
  if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { partnerId: new ObjectId(partnerId) };
}

export function createMongoSavedReplyRepository(deps: {
  db: Db;
  mongo: MongoClient;
  audit: AuditService;
  outbox: OutboxService;
  now: () => Date;
}): SavedReplyRepository {
  const { db } = deps;
  const collection = db.collection<SavedReplyDoc>(SAVED_REPLIES);
  const toRecord = (doc: SavedReplyDoc): SavedReplyRecord => ({
    _id: doc._id,
    partnerId: doc.partnerId?.toHexString() ?? null,
    title: doc.title,
    body: doc.body,
    issueType: doc.issueType,
    updatedAt: doc.updatedAt,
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
        action: `saved_reply.${action}`,
        entity: { type: 'saved_reply', id: id.toHexString() },
        ...(requestId ? { requestId } : {}),
        metadata: { partnerId: scope.partnerId },
      },
      session,
    );
    await deps.outbox.enqueue(session, {
      type: `saved_reply.${action}`,
      payload: { savedReplyId: id.toHexString(), partnerId: scope.partnerId, actorId },
    });
  };
  return {
    async list(scope: Scope, query: PaginationQuery): Promise<SavedReplyRecord[]> {
      const filters: Filter<SavedReplyDoc>[] = [scopeFilter(scope)];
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
    async create(scope, input: StaffSavedReplyInput, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const doc: SavedReplyDoc = {
          _id: new ObjectId(),
          seedKey: null,
          partnerId: scope.partnerId ? new ObjectId(scope.partnerId) : null,
          title: input.title,
          body: input.body,
          issueType: input.issueType,
          updatedAt: deps.now(),
        };
        await collection.insertOne(doc, { session });
        await recordMutation(session, 'created', doc._id, scope, actorId, requestId);
        return toRecord(doc);
      });
    },
    async update(scope, id, patch, actorId, requestId) {
      return withTransaction(deps.mongo, async (session) => {
        const result = await collection.updateOne(
          { $and: [scopeFilter(scope), { _id: id }] },
          { $set: { ...patch, updatedAt: deps.now() } },
          { session },
        );
        if (result.matchedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Saved reply not found.');
        const updated = await collection.findOne({ _id: id }, { session });
        if (!updated) throw new DomainError('INTERNAL_ERROR', 'Updated saved reply was not found.');
        await recordMutation(session, 'updated', id, scope, actorId, requestId);
        return toRecord(updated);
      });
    },
    async delete(scope, id, actorId, requestId) {
      await withTransaction(deps.mongo, async (session) => {
        const result = await collection.deleteOne(
          { $and: [scopeFilter(scope), { _id: id }] },
          { session },
        );
        if (result.deletedCount !== 1)
          throw new DomainError('NOT_FOUND', 'Saved reply not found.');
        await recordMutation(session, 'deleted', id, scope, actorId, requestId);
      });
    },
  };
}
