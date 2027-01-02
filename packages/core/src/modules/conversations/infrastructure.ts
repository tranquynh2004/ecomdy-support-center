import type { StaffActivityItem } from '@ecomdy/contracts';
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
import type { AuditDocument } from '../audit';
import { decodeUpdatedCursor } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import type { Scope } from '../../shared/scope';
import type {
  ConversationFilters,
  ConversationMutation,
  ConversationRepository,
  CustomerConversationMutation,
  CustomerConversationQuery,
  CommonIssueAggregate,
  MostAskedAggregate,
} from './domain';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';

const CUSTOMER_FALLBACK_MESSAGE =
  "Thanks for your message. We're looking into it, please check back here for a reply.";
const CUSTOMER_FOLLOW_UP_MESSAGE =
  "Got it. I've added that to your request, please check back here for a reply.";

const ACTIVITY_TYPES: Record<string, StaffActivityItem['type']> = {
  'conversation.customer_created': 'new_request',
  'conversation.customer_handed_off': 'new_request',
  'conversation.reply': 'replied',
  'conversation.request_info': 'asked_info',
  'conversation.add_note': 'note',
  'conversation.resolve': 'solved',
  'conversation.assign': 'assigned',
  'conversation.escalate': 'escalated',
  'conversation.send_back': 'sent_back',
};
const PARTNER_SEES: StaffActivityItem['type'][] = ['replied', 'solved', 'sent_back', 'new_request'];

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
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation is already resolved.',
          );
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
          authorPartnerId:
            scope.side === 'PARTNER' && scope.partnerId ? new ObjectId(scope.partnerId) : null,
        };
        set.status = mutation.solve ? 'SOLVED' : 'TEAM_REPLIED';
        if (mutation.solve) set.resolvedFromStatus = current.status;
        else unset.resolvedFromStatus = '';
      } else if (mutation.type === 'REQUEST_INFO') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation is already resolved.',
          );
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
          authorPartnerId:
            scope.side === 'PARTNER' && scope.partnerId ? new ObjectId(scope.partnerId) : null,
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
          authorPartnerId:
            scope.side === 'PARTNER' && scope.partnerId ? new ObjectId(scope.partnerId) : null,
        };
      } else if (mutation.type === 'ASSIGN') {
        if (current.status === 'SOLVED' || current.status === 'CLOSED')
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation is already resolved.',
          );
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
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation is already resolved.',
          );
        set.urgency = mutation.urgency;
        set.replyTimeHours =
          mutation.urgency === 'URGENT' ? 1 : mutation.urgency === 'LOW' ? 24 : 4;
      } else if (mutation.type === 'ESCALATE') {
        if (scope.side !== 'PARTNER' || current.partnerId?.toHexString() !== scope.partnerId)
          throw new DomainError('FORBIDDEN', 'Only the owning partner can escalate this request.');
        if (
          current.handledBy !== 'PARTNER' ||
          current.status === 'SOLVED' ||
          current.status === 'CLOSED'
        )
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation cannot be escalated.',
          );
        set.handledBy = 'ECOMDY';
        set.escalation = { state: 'ESCALATED', note: mutation.note, agentId: actorId, at: now };
        set.assigneeId = null;
        if (current.status === 'TEAM_REPLIED' || current.status === 'WAITING_FOR_CUSTOMER')
          set.status = 'WAITING_FOR_TEAM';
      } else if (mutation.type === 'SEND_BACK') {
        if (scope.side !== 'ECOMDY' || !current.partnerId)
          throw new DomainError('FORBIDDEN', 'Only Ecomdy can send a partner request back.');
        if (current.handledBy !== 'ECOMDY' || current.escalation?.state !== 'ESCALATED')
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This conversation is not escalated to Ecomdy.',
          );
        set.handledBy = 'PARTNER';
        set.escalation = { state: 'SENT_BACK', note: mutation.note, agentId: actorId, at: now };
        set.assigneeId = null;
      } else {
        if (mutation.type === 'UNDO_RESOLVE') {
          if (current.status !== 'SOLVED' || !current.resolvedFromStatus)
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This resolution can no longer be undone.',
            );
          set.status = current.resolvedFromStatus;
          unset.resolvedFromStatus = '';
        } else {
          if (current.status === 'SOLVED' || current.status === 'CLOSED')
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This conversation is already resolved.',
            );
          const hasReply = await messages.findOne(
            { conversationId, from: 'TEAM', visibility: { $ne: 'INTERNAL' } },
            { session, projection: { _id: 1 } },
          );
          if (!hasReply)
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'Reply to the customer before resolving.',
            );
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
            ...(mutation.type === 'REPLY' ? { solve: mutation.solve } : {}),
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

      const conversation = await conversations.findOne({ _id: conversationId }, { session });
      if (!conversation) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      return { conversation, note };
    });
  }

  async function mutateCustomer(
    tokenHash: string,
    mutation: CustomerConversationMutation,
    requestId?: string,
  ): Promise<ConversationDoc> {
    if (!/^[a-f0-9]{64}$/.test(tokenHash))
      throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');

    return withTransaction(deps.mongo, async (session) => {
      const now = deps.now();
      let conversation: ConversationDoc;
      let conversationId: ObjectId;
      let messagesToInsert: MessageDoc[] = [];
      let action: string;

      if (mutation.type === 'CREATE') {
        conversationId = new ObjectId();
        const transferred = mutation.botAnswer === null;
        conversation = {
          _id: conversationId,
          seedKey: `runtime:${conversationId.toHexString()}`,
          title: mutation.text.slice(0, 120),
          summary: mutation.text.slice(0, 500),
          customer: { email: '', knownAccount: false, productIds: [] },
          productId: null,
          partnerId: null,
          partnerName: null,
          handledBy: 'ECOMDY',
          urgency: 'NORMAL',
          replyTimeHours: 4,
          escalation: null,
          entry: 'WEBSITE',
          status: transferred ? 'WAITING_FOR_TEAM' : 'BOT_ANSWERING',
          issueType: mutation.appealOffer ? 'ACCOUNT_BLOCKED' : null,
          assigneeId: null,
          appealId: null,
          customerTokenHash: tokenHash,
          customerHiddenAt: null,
          createdAt: now,
          updatedAt: now,
        };
        messagesToInsert = [
          customerMessage(conversationId, mutation.text, now),
          botMessage(conversationId, mutation.botAnswer ?? CUSTOMER_FALLBACK_MESSAGE, now),
        ];
        await conversations.insertOne(conversation, { session });
        action = 'conversation.customer_created';
      } else {
        const current = await conversations.findOne(
          {
            _id: mutation.conversationId,
            customerTokenHash: tokenHash,
            customerHiddenAt: null,
          },
          { session },
        );
        if (!current) throw new DomainError('NOT_FOUND', 'Conversation not found.');
        conversationId = current._id;
        conversation = current;
        if (
          (mutation.type === 'HANDOFF' && current.status === 'WAITING_FOR_TEAM') ||
          (mutation.type === 'RESOLVE' && current.status === 'SOLVED')
        )
          return current;
        if (mutation.type === 'RATE' && current.customerRating?.done) {
          const sameRating =
            current.customerRating.stars === mutation.stars &&
            current.customerRating.comment === mutation.comment &&
            current.customerRating.done === mutation.done;
          if (sameRating) return current;
          throw new DomainError(
            'INVALID_STATE_TRANSITION',
            'This rating has already been submitted.',
          );
        }
        const set: Partial<ConversationDoc> = { updatedAt: now };
        let nextStatus = current.status;

        if (mutation.type === 'SEND') {
          if (current.status === 'CLOSED')
            throw new DomainError('INVALID_STATE_TRANSITION', 'This conversation is closed.');
          messagesToInsert.push(customerMessage(conversationId, mutation.text, now));
          action =
            current.status === 'SOLVED'
              ? 'conversation.customer_reopened'
              : 'conversation.customer_message_created';
          if (current.status === 'SOLVED') {
            nextStatus = 'WAITING_FOR_TEAM';
            if (mutation.botAnswer)
              messagesToInsert.push(botMessage(conversationId, mutation.botAnswer, now));
          } else if (
            current.status === 'WAITING_FOR_TEAM' &&
            !(await messages.findOne(
              { conversationId, from: 'TEAM', visibility: { $ne: 'INTERNAL' } },
              { session },
            ))
          ) {
            messagesToInsert.push(
              botMessage(conversationId, mutation.botAnswer ?? CUSTOMER_FOLLOW_UP_MESSAGE, now),
            );
          } else if (current.status === 'BOT_ANSWERING') {
            if (mutation.appealOffer) set.issueType = 'ACCOUNT_BLOCKED';
            if (mutation.botAnswer)
              messagesToInsert.push(botMessage(conversationId, mutation.botAnswer, now));
            else {
              messagesToInsert.push(botMessage(conversationId, CUSTOMER_FALLBACK_MESSAGE, now));
              nextStatus = 'WAITING_FOR_TEAM';
            }
          } else if (
            current.status === 'TEAM_REPLIED' ||
            current.status === 'WAITING_FOR_CUSTOMER'
          ) {
            nextStatus = 'WAITING_FOR_TEAM';
          }
        } else if (mutation.type === 'HANDOFF') {
          if (current.status !== 'BOT_ANSWERING')
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This conversation cannot be handed off.',
            );
          messagesToInsert.push(botMessage(conversationId, CUSTOMER_FALLBACK_MESSAGE, now));
          nextStatus = 'WAITING_FOR_TEAM';
          action = 'conversation.customer_handed_off';
        } else if (mutation.type === 'RESOLVE') {
          if (current.status === 'SOLVED' || current.status === 'CLOSED')
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'This conversation is already resolved.',
            );
          set.resolvedFromStatus = current.status;
          set.customerResolvedAt = now;
          nextStatus = 'SOLVED';
          action = 'conversation.customer_resolved';
        } else {
          if (current.status !== 'SOLVED')
            throw new DomainError(
              'INVALID_STATE_TRANSITION',
              'Resolve the conversation before rating it.',
            );
          set.customerRating = {
            stars: mutation.stars,
            comment: mutation.comment,
            done: mutation.done,
            submittedAt: now,
          };
          action = 'conversation.customer_rated';
        }

        if (mutation.type !== 'RATE') set.status = nextStatus;
        const unset =
          mutation.type === 'SEND' && current.status === 'SOLVED'
            ? { resolvedFromStatus: '' as const }
            : null;
        const changed = await conversations.updateOne(
          {
            _id: conversationId,
            customerTokenHash: tokenHash,
            customerHiddenAt: null,
            status: current.status,
            updatedAt: current.updatedAt,
          },
          {
            $set: set,
            ...(unset ? { $unset: unset } : {}),
            $inc: { version: 1 },
          },
          { session },
        );
        if (changed.modifiedCount !== 1)
          throw new DomainError('CONFLICT', 'Conversation changed. Reload and try again.');
      }

      if ((mutation.type === 'CREATE' || mutation.type === 'SEND') && mutation.articles?.length) {
        const target =
          messagesToInsert.findLast((message) => message.from === 'BOT') ?? messagesToInsert.at(-1);
        if (target) target.articles = mutation.articles;
      }

      if (messagesToInsert.length > 0) await messages.insertMany(messagesToInsert, { session });
      await deps.audit.record(
        {
          actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
          action,
          entity: { type: 'conversation', id: conversationId.toHexString() },
          ...(requestId ? { requestId } : {}),
          metadata: {
            ...(mutation.type === 'CREATE' ? { status: conversation.status } : {}),
            ...(mutation.type === 'RATE' ? { stars: mutation.stars, done: mutation.done } : {}),
            ...(mutation.type === 'SEND' && conversation.status === 'SOLVED'
              ? { reopenedFrom: 'SOLVED' }
              : {}),
          },
        },
        session,
      );
      await deps.outbox.enqueue(session, {
        type: action,
        payload: { conversationId: conversationId.toHexString() },
      });

      const saved = await conversations.findOne(
        {
          _id: conversationId,
          customerTokenHash: tokenHash,
          customerHiddenAt: null,
        },
        { session },
      );
      if (!saved) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      return saved;
    });
  }

  function customerMessage(conversationId: ObjectId, text: string, sentAt: Date): MessageDoc {
    const id = new ObjectId();
    return {
      _id: id,
      seedKey: `runtime:${id.toHexString()}`,
      conversationId,
      from: 'CUSTOMER',
      text,
      sentAt,
      visibility: 'PUBLIC',
    };
  }

  function botMessage(conversationId: ObjectId, text: string, sentAt: Date): MessageDoc {
    const id = new ObjectId();
    return {
      _id: id,
      seedKey: `runtime:${id.toHexString()}`,
      conversationId,
      from: 'BOT',
      text,
      sentAt,
      visibility: 'PUBLIC',
    };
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
    async listCustomer(tokenHash: string, query: CustomerConversationQuery) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
      const cursor = decodeUpdatedCursor(query.cursor);
      return conversations
        .find({
          customerTokenHash: tokenHash,
          customerHiddenAt: null,
          ...(cursor
            ? {
                $or: [
                  { updatedAt: { $lt: cursor.updatedAt } },
                  { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } },
                ],
              }
            : {}),
        })
        .sort({ updatedAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .toArray();
    },
    async findCustomer(tokenHash: string, id: ObjectId) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
      return conversations.findOne({
        _id: id,
        customerTokenHash: tokenHash,
        customerHiddenAt: null,
      });
    },
    async hideCustomerConversation(tokenHash, conversationId, requestId) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
      await withTransaction(deps.mongo, async (session) => {
        const now = deps.now();
        const changed = await conversations.updateOne(
          {
            _id: conversationId,
            customerTokenHash: tokenHash,
            customerHiddenAt: null,
          },
          { $set: { customerHiddenAt: now }, $inc: { version: 1 } },
          { session },
        );
        if (changed.matchedCount === 0) {
          const owned = await conversations.findOne(
            { _id: conversationId, customerTokenHash: tokenHash },
            { session, projection: { _id: 1 } },
          );
          if (!owned) throw new DomainError('NOT_FOUND', 'Conversation not found.');
          return;
        }
        await deps.audit.record(
          {
            actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
            action: 'conversation.customer_hidden',
            entity: { type: 'conversation', id: conversationId.toHexString() },
            ...(requestId ? { requestId } : {}),
          },
          session,
        );
        await deps.outbox.enqueue(session, {
          type: 'conversation.customer_hidden',
          payload: { conversationId: conversationId.toHexString() },
        });
      });
    },
    async hideAllCustomerConversations(tokenHash, requestId) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
      await withTransaction(deps.mongo, async (session) => {
        const changed = await conversations.updateMany(
          { customerTokenHash: tokenHash, customerHiddenAt: null },
          { $set: { customerHiddenAt: deps.now() }, $inc: { version: 1 } },
          { session },
        );
        if (changed.modifiedCount === 0) return;

        const operationId = new ObjectId().toHexString();
        await deps.audit.record(
          {
            actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
            action: 'conversation.customer_history_cleared',
            entity: { type: 'customer_history', id: operationId },
            ...(requestId ? { requestId } : {}),
            metadata: { conversationCount: changed.modifiedCount },
          },
          session,
        );
        await deps.outbox.enqueue(session, {
          type: 'conversation.customer_history_cleared',
          payload: { operationId, conversationCount: changed.modifiedCount },
        });
      });
    },
    async attachCustomerAppeal(tokenHash, conversationId, appealId, requestId) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
      await withTransaction(deps.mongo, async (session) => {
        const current = await conversations.findOne(
          { _id: conversationId, customerTokenHash: tokenHash, customerHiddenAt: null },
          { session },
        );
        if (!current) throw new DomainError('NOT_FOUND', 'Conversation not found.');
        if (current.appealId?.equals(appealId)) return;
        if (current.appealId)
          throw new DomainError('CONFLICT', 'A different appeal is already attached.');
        const now = deps.now();
        const changed = await conversations.updateOne(
          {
            _id: conversationId,
            customerTokenHash: tokenHash,
            customerHiddenAt: null,
            appealId: null,
            updatedAt: current.updatedAt,
          },
          {
            $set: {
              appealId,
              status: 'WAITING_FOR_TEAM',
              issueType: 'ACCOUNT_BLOCKED',
              updatedAt: now,
            },
            $inc: { version: 1 },
          },
          { session },
        );
        if (changed.modifiedCount !== 1)
          throw new DomainError('CONFLICT', 'Conversation changed. Reload and try again.');
        await deps.audit.record(
          {
            actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
            action: 'conversation.appeal_attached',
            entity: { type: 'conversation', id: conversationId.toHexString() },
            ...(requestId ? { requestId } : {}),
            metadata: { appealId: appealId.toHexString() },
          },
          session,
        );
        await deps.outbox.enqueue(session, {
          type: 'conversation.appeal_attached',
          payload: {
            conversationId: conversationId.toHexString(),
            appealId: appealId.toHexString(),
          },
        });
      });
    },
    mutateCustomer,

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
    async listSearchTexts(conversationIds) {
      if (conversationIds.length === 0) return new Map();
      const rows = await messages
        .aggregate<{ _id: ObjectId; text: string }>([
          {
            $match: {
              conversationId: { $in: conversationIds },
              visibility: { $ne: 'INTERNAL' },
            },
          },
          { $sort: { sentAt: -1, _id: -1 } },
          { $group: { _id: '$conversationId', texts: { $push: '$text' } } },
          {
            $project: {
              text: {
                $reduce: {
                  input: { $slice: ['$texts', 20] },
                  initialValue: '',
                  in: { $concat: ['$$value', ' ', '$$this'] },
                },
              },
            },
          },
        ])
        .toArray();
      return new Map(rows.map((row) => [row._id.toHexString(), row.text]));
    },
    async listActivity(scope: Scope, limit: number): Promise<StaffActivityItem[]> {
      const entries = await db
        .collection<AuditDocument>('audit_logs')
        .find({
          'entity.type': 'conversation',
          action: { $in: Object.keys(ACTIVITY_TYPES) },
        })
        .sort({ at: -1 })
        .limit(500)
        .toArray();
      const visible = await conversations
        .find(
          {
            $and: [
              conversationScopeFilter(scope),
              { _id: { $in: entries.map((entry) => new ObjectId(entry.entity.id)) } },
            ],
          },
          { projection: { _id: 1 } },
        )
        .toArray();
      const visibleIds = new Set(visible.map((doc) => doc._id.toHexString()));
      const ownIds =
        scope.side === 'PARTNER' && scope.partnerId
          ? new Set(
              (
                await staffUsers
                  .find({ partnerId: new ObjectId(scope.partnerId) }, { projection: { _id: 1 } })
                  .toArray()
              ).map((user) => user._id.toHexString()),
            )
          : null;
      const items: StaffActivityItem[] = [];
      for (const entry of entries) {
        if (!visibleIds.has(entry.entity.id)) continue;
        if (entry.metadata?.status === 'BOT_ANSWERING') continue;
        const type =
          entry.action === 'conversation.reply' && entry.metadata?.solve
            ? 'solved'
            : ACTIVITY_TYPES[entry.action]!;
        const actorId = entry.actor.type === 'STAFF' ? entry.actor.id : null;
        if (ownIds && actorId && !ownIds.has(actorId) && !PARTNER_SEES.includes(type)) continue;
        const assignee = entry.metadata?.assigneeId;
        items.push({
          id: entry._id,
          type,
          at: entry.at.toISOString(),
          requestId: entry.entity.id,
          actorId,
          assigneeId: typeof assignee === 'string' ? assignee : null,
        });
        if (items.length === limit) break;
      }
      return items;
    },

    async createdSince(since: Date) {
      const docs = await conversations
        .find({ createdAt: { $gte: since } }, { projection: { createdAt: 1 } })
        .limit(10_000)
        .toArray();
      return docs.map((doc) => doc.createdAt);
    },

    async aggregateCommonIssues(since: Date) {
      return conversations
        .aggregate<CommonIssueAggregate>([
          { $match: { createdAt: { $gte: since } } },
          {
            $lookup: {
              from: MESSAGES,
              let: { conversationId: '$_id' },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        { $eq: ['$conversationId', '$$conversationId'] },
                        { $ne: ['$visibility', 'INTERNAL'] },
                      ],
                    },
                  },
                },
                { $project: { from: 1 } },
              ],
              as: 'visibleMessages',
            },
          },
          {
            $addFields: {
              botCount: {
                $size: {
                  $filter: {
                    input: '$visibleMessages',
                    as: 'message',
                    cond: { $eq: ['$$message.from', 'BOT'] },
                  },
                },
              },
              teamCount: {
                $size: {
                  $filter: {
                    input: '$visibleMessages',
                    as: 'message',
                    cond: { $eq: ['$$message.from', 'TEAM'] },
                  },
                },
              },
            },
          },
          {
            $group: {
              _id: { product: '$productName', issueType: { $ifNull: ['$issueType', 'GENERAL'] } },
              requests: { $sum: 1 },
              partnerIds: { $addToSet: '$partnerId' },
              botAnswered: {
                $sum: {
                  $cond: [{ $and: [{ $gt: ['$botCount', 0] }, { $eq: ['$teamCount', 0] }] }, 1, 0],
                },
              },
            },
          },
          {
            $project: {
              _id: 0,
              product: { $ifNull: ['$_id.product', 'Website'] },
              issueType: '$_id.issueType',
              requests: 1,
              botAnswered: 1,
              partnerCount: {
                $size: {
                  $filter: {
                    input: '$partnerIds',
                    as: 'partnerId',
                    cond: { $ne: ['$$partnerId', null] },
                  },
                },
              },
            },
          },
          { $sort: { requests: -1, product: 1 } },
          { $limit: 100 },
        ])
        .toArray();
    },
    async aggregateMostAsked(scope, since: Date, weekSince: Date) {
      return conversations
        .aggregate<MostAskedAggregate>([
          { $match: conversationScopeFilter(scope) },
          {
            $lookup: {
              from: MESSAGES,
              localField: '_id',
              foreignField: 'conversationId',
              pipeline: [
                {
                  $match: {
                    from: 'CUSTOMER',
                    visibility: { $ne: 'INTERNAL' },
                    sentAt: { $gte: since },
                  },
                },
                { $project: { text: 1, sentAt: 1 } },
              ],
              as: 'customerMessages',
            },
          },
          { $unwind: '$customerMessages' },
          {
            $group: {
              _id: {
                question: { $toLower: { $trim: { input: '$customerMessages.text' } } },
                issueType: '$issueType',
                productId: '$productId',
              },
              question: { $first: '$customerMessages.text' },
              timesAsked: { $sum: 1 },
              timesThisWeek: {
                $sum: {
                  $cond: [{ $gte: ['$customerMessages.sentAt', weekSince] }, 1, 0],
                },
              },
              lastAskedAt: { $max: '$customerMessages.sentAt' },
            },
          },
          {
            $project: {
              _id: 0,
              question: 1,
              issueType: '$_id.issueType',
              productId: '$_id.productId',
              timesAsked: 1,
              timesThisWeek: 1,
              lastAskedAt: 1,
            },
          },
          { $sort: { timesAsked: -1, lastAskedAt: -1 } },
          { $limit: 100 },
        ])
        .toArray();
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
          $and: [{ conversationId, visibility: 'INTERNAL' }, authorScope],
        })
        .sort({ sentAt: 1, _id: 1 })
        .limit(limit)
        .toArray();
    },
    mutate,
  };
}
