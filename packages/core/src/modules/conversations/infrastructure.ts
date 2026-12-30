import { CONVERSATIONS, MESSAGES, type ConversationDoc, type MessageDoc } from '@ecomdy/database';
import type { Db, Filter } from 'mongodb';
import { ObjectId } from 'mongodb';
import { decodeUpdatedCursor } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
import type { ConversationFilters, ConversationRepository } from './domain';

function scopeFilter(scope: Scope): Filter<ConversationDoc> {
  if (scope.side === 'ECOMDY')
    return {
      $or: [{ partnerId: null }, { partnerId: { $ne: null }, handledBy: 'ECOMDY' }],
    };
  const partnerId = scope.partnerId;
  if (partnerId === null || !/^[a-f0-9]{24}$/.test(partnerId))
    throw new DomainError('FORBIDDEN', 'Partner scope is missing or invalid.');
  return { partnerId: new ObjectId(partnerId) };
}

function listFilter(scope: Scope, filters: ConversationFilters): Filter<ConversationDoc> {
  const conditions: Filter<ConversationDoc>[] = [scopeFilter(scope)];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.assigneeId) conditions.push({ assigneeId: new ObjectId(filters.assigneeId) });
  if (filters.handledBy) conditions.push({ handledBy: filters.handledBy });
  if (filters.q) conditions.push({ $text: { $search: filters.q } });
  const cursor = decodeUpdatedCursor(filters.cursor);
  if (cursor) {
    conditions.push({
      $or: [
        { updatedAt: { $lt: cursor.updatedAt } },
        { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } },
      ],
    });
  }
  return { $and: conditions };
}

export function createMongoConversationRepository(db: Db): ConversationRepository {
  const conversations = db.collection<ConversationDoc>(CONVERSATIONS);
  const messages = db.collection<MessageDoc>(MESSAGES);
  return {
    async list(scope, filters) {
      return conversations
        .find(listFilter(scope, filters))
        .sort({ updatedAt: -1, _id: -1 })
        .limit(filters.limit + 1)
        .toArray();
    },

    async findVisible(scope, id) {
      return conversations.findOne({ $and: [scopeFilter(scope), { _id: id }] });
    },

    async listMessages(conversationId, limit) {
      const docs = await messages
        .find({ conversationId })
        .sort({ sentAt: -1, _id: -1 })
        .limit(limit + 1)
        .toArray();
      return {
        messages: docs.slice(0, limit).reverse(),
        hasMore: docs.length > limit,
      };
    },
  };
}
