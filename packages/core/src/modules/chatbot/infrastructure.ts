import { BOT_ANSWERS, type BotAnswerDoc } from '@ecomdy/database';
import type { PaginationQuery } from '@ecomdy/contracts';
import type { Db, Filter } from 'mongodb';
import { ObjectId } from 'mongodb';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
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

export function createMongoBotAnswerRepository(db: Db): BotAnswerRepository {
  const collection = db.collection<BotAnswerDoc>(BOT_ANSWERS);
  return {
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
      return docs.map((doc) => ({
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
      }));
    },
  };
}
