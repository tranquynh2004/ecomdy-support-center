import {
  CONVERSATIONS,
  MESSAGES,
  STAFF_USERS,
  type ConversationDoc,
  type MessageDoc,
  type StaffUserDoc,
} from '@ecomdy/database';
import type { Db, Filter, MongoClient } from 'mongodb';
import { ObjectId } from 'mongodb';
import { withTransaction } from '../../shared/transaction';
import { decodeUpdatedCursor } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
import type {
  ConversationFilters,
  ConversationMutation,
  ConversationRepository,
} from './domain';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';

export function conversationScopeFilter(scope: Scope): Filter<ConversationDoc> {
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
  const conditions: Filter<ConversationDoc>[] = [conversationScopeFilter(scope)];
  if (filters.status)
    conditions.push(
      Array.isArray(filters.status)
        ? { status: { $in: filters.status } }
        : { status: filters.status },
    );
  if (filters.assigneeId) conditions.push({ assigneeId: new ObjectId(filters.assigneeId) });
  if (filters.handledBy) conditions.push({ handledBy: filters.handledBy });
  if (filters.urgency) conditions.push({ urgency: filters.urgency });
  if (filters.productId) conditions.push({ productId: new ObjectId(filters.productId) });
  if (filters.partnerId) conditions.push({ partnerId: new ObjectId(filters.partnerId) });
  if (filters.unassigned) conditions.push({ assigneeId: null });
  if (filters.appealsOnly) conditions.push({ appealId: { $ne: null } });
  if (filters.escalated === true)
    conditions.push({ handledBy: 'ECOMDY', 'escalation.state': 'ESCALATED' });
  else if (filters.escalated === false)
    conditions.push({ 'escalation.state': { $ne: 'ESCALATED' } });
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

export function createMongoConversationRepository(deps: {
  mongo: MongoClient;
  db: Db;
  now: () => Date;
  audit: AuditService;
  outbox: OutboxService;
}): ConversationRepository {
  const { db } = deps;
  const conversations = db.collection<ConversationDoc>(CONVERSATIONS);
  const messages = db.collection<MessageDoc>(MESSAGES);
  const staffUsers = db.collection<StaffUserDoc>(STAFF_USERS);

  async function mutate(
    scope: Scope,
    conversationId: ObjectId,
    actorId: ObjectId,
    requestId: string | undefined,
    mutation: ConversationMutation,
  ): Promise<{ conversation: ConversationDoc; note: MessageDoc | null }> {
    return withTransaction(deps.mongo, async (session) => {
      const current = await conversations.findOne(
        { $and: [conversationScopeFilter(scope), { _id: conversationId }] },
        { session },
      );
      if (!current) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const now = deps.now();
      const set: Partial<ConversationDoc> = { updatedAt: now };
      const unset: Record<string, ''> = {};
      let message: MessageDoc | null = null;
      let note: MessageDoc | null = null;

      if (mutation.type === 'REPLY') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is already resolved.');
        message = {
          _id: new ObjectId(),
          seedKey: `runtime:${new ObjectId().toHexString()}`,
          conversationId,
          from: 'TEAM',
          text: mutation.text,
          sentAt: now,
          agentId: actorId,
          visibility: 'PUBLIC',
          authorSide: scope.side,
          authorPartnerId: scope.side === 'PARTNER' && scope.partnerId
            ? new ObjectId(scope.partnerId)
            : null,
        };
        set.status = mutation.solve ? 'SOLVED' : 'TEAM_REPLIED';
        if (mutation.solve) set.resolvedFromStatus = current.status;
        else unset.resolvedFromStatus = '';
      } else if (mutation.type === 'REQUEST_INFO') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is already resolved.');
        message = {
          _id: new ObjectId(),
          seedKey: `runtime:${new ObjectId().toHexString()}`,
          conversationId,
          from: 'TEAM',
          text: mutation.text,
          sentAt: now,
          agentId: actorId,
          visibility: 'PUBLIC',
          authorSide: scope.side,
          authorPartnerId: scope.side === 'PARTNER' && scope.partnerId
            ? new ObjectId(scope.partnerId)
            : null,
        };
        set.status = 'WAITING_FOR_CUSTOMER';
      } else if (mutation.type === 'ADD_NOTE') {
        note = {
          _id: new ObjectId(),
          seedKey: `runtime:${new ObjectId().toHexString()}`,
          conversationId,
          from: 'TEAM',
          text: mutation.text,
          sentAt: now,
          agentId: actorId,
          visibility: 'INTERNAL',
          authorSide: scope.side,
          authorPartnerId: scope.side === 'PARTNER' && scope.partnerId
            ? new ObjectId(scope.partnerId)
            : null,
        };
      } else if (mutation.type === 'ASSIGN') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is already resolved.');
        let assigneeId: ObjectId | null = null;
        if (mutation.assigneeId) {
          assigneeId = new ObjectId(mutation.assigneeId);
          const assignmentScope =
            scope.side === 'ECOMDY'
              ? { side: 'ECOMDY' as const, partnerId: null }
              : { side: 'PARTNER' as const, partnerId: new ObjectId(scope.partnerId!) };
          const target = await staffUsers.findOne(
            { _id: assigneeId, ...assignmentScope, isActive: true },
            { session },
          );
          if (!target) throw new DomainError('FORBIDDEN', 'Assignee is not on your active team.');
        }
        set.assigneeId = assigneeId;
      } else if (mutation.type === 'CHANGE_URGENCY') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is already resolved.');
        set.urgency = mutation.urgency;
        set.replyTimeHours =
          mutation.urgency === 'URGENT' ? 1 : mutation.urgency === 'LOW' ? 24 : 4;
      } else if (mutation.type === 'ESCALATE') {
        if (scope.side !== 'PARTNER' || current.partnerId?.toHexString() !== scope.partnerId)
          throw new DomainError('FORBIDDEN', 'Only the owning partner can escalate this request.');
        if (current.handledBy !== 'PARTNER' || current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation cannot be escalated.');
        set.handledBy = 'ECOMDY';
        set.escalation = { state: 'ESCALATED', note: mutation.note, agentId: actorId, at: now };
        set.assigneeId = null;
        if (current.status === 'TEAM_REPLIED' || current.status === 'WAITING_FOR_CUSTOMER')
          set.status = 'WAITING_FOR_TEAM';
      } else if (mutation.type === 'SEND_BACK') {
        if (scope.side !== 'ECOMDY' || !current.partnerId)
          throw new DomainError('FORBIDDEN', 'Only Ecomdy can send a partner request back.');
        if (current.handledBy !== 'ECOMDY' || current.escalation?.state !== 'ESCALATED')
          throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is not escalated to Ecomdy.');
        set.handledBy = 'PARTNER';
        set.escalation = { state: 'SENT_BACK', note: mutation.note, agentId: actorId, at: now };
        set.assigneeId = null;
      } else {
        if (mutation.type === 'UNDO_RESOLVE') {
          if (current.status !== 'SOLVED' || !current.resolvedFromStatus)
            throw new DomainError('INVALID_STATE_TRANSITION', 'This resolution can no longer be undone.');
          set.status = current.resolvedFromStatus;
          unset.resolvedFromStatus = '';
        } else {
          if (current.status === 'SOLVED' || current.status === 'CLOSED')
            throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is already resolved.');
          const hasReply = await messages.findOne(
            { conversationId, from: 'TEAM', visibility: { $ne: 'INTERNAL' } },
            { session, projection: { _id: 1 } },
          );
          if (!hasReply)
            throw new DomainError('INVALID_STATE_TRANSITION', 'Reply to the customer before resolving.');
          set.status = 'SOLVED';
          set.resolvedFromStatus = current.status;
        }
      }

      const changed = await conversations.updateOne(
        {
          $and: [
            conversationScopeFilter(scope),
            {
              _id: conversationId,
              status: current.status,
              handledBy: current.handledBy,
            },
          ],
        },
        {
          $set: set,
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { session },
      );
      if (changed.modifiedCount !== 1)
        throw new DomainError('CONFLICT', 'Conversation changed. Reload and try again.');

      if (message) await messages.insertOne(message, { session });
      if (note) await messages.insertOne(note, { session });

      const action = mutation.type.toLowerCase();
      await deps.audit.record(
        {
          actor: { type: 'STAFF', id: actorId.toHexString() },
          action: `conversation.${action}`,
          entity: { type: 'conversation', id: conversationId.toHexString() },
          ...(requestId ? { requestId } : {}),
          metadata: {
            ...(mutation.type === 'CHANGE_URGENCY' ? { urgency: mutation.urgency } : {}),
            ...(mutation.type === 'ASSIGN'
              ? {
                  assigneeId: mutation.assigneeId,
                  ...(mutation.reason ? { reason: mutation.reason } : {}),
                }
              : {}),
          },
        },
        session,
      );
      await deps.outbox.enqueue(session, {
        type: `conversation.${action}`,
        payload: { conversationId: conversationId.toHexString(), actorId: actorId.toHexString() },
      });

      const conversation = await conversations.findOne(
        { _id: conversationId },
        { session },
      );
      if (!conversation) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      return { conversation, note };
    });
  }

  return {
    async list(scope, filters) {
      return conversations
        .find(listFilter(scope, filters))
        .sort({ updatedAt: -1, _id: -1 })
        .limit(filters.limit + 1)
        .toArray();
    },

    async findVisible(scope, id) {
      return conversations.findOne({ $and: [conversationScopeFilter(scope), { _id: id }] });
    },

    async listMessages(conversationId, limit) {
      const docs = await messages
        .find({ conversationId, visibility: { $ne: 'INTERNAL' } })
        .sort({ sentAt: -1, _id: -1 })
        .limit(limit + 1)
        .toArray();
      return {
        messages: docs.slice(0, limit).reverse(),
        hasMore: docs.length > limit,
      };
    },
    async listNotes(scope, conversationId, limit) {
      const authorScope =
        scope.side === 'ECOMDY'
          ? { authorSide: 'ECOMDY' as const }
          : {
              authorSide: 'PARTNER' as const,
              authorPartnerId: new ObjectId(scope.partnerId!),
            };
      return messages
        .find({
          $and: [
            { conversationId, visibility: 'INTERNAL' },
            authorScope,
          ],
        })
        .sort({ sentAt: 1, _id: 1 })
        .limit(limit)
        .toArray();
    },
    mutate,
  };
}
