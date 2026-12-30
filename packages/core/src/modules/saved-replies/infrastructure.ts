import { SAVED_REPLIES, type SavedReplyDoc } from '@ecomdy/database';
import type { PaginationQuery } from '@ecomdy/contracts';
import type { Db, Filter } from 'mongodb';
import { ObjectId } from 'mongodb';
import { DomainError } from '../../shared/errors';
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

export function createMongoSavedReplyRepository(db: Db): SavedReplyRepository {
  const collection = db.collection<SavedReplyDoc>(SAVED_REPLIES);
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
      return docs.map((doc) => ({
        _id: doc._id,
        partnerId: doc.partnerId?.toHexString() ?? null,
        title: doc.title,
        body: doc.body,
        issueType: doc.issueType,
        updatedAt: doc.updatedAt,
      }));
    },
  };
}
