import {
  objectIdSchema,
  type StaffInternalNote,
  type StaffConversationDetail,
  type StaffConversationMessage,
  type StaffConversationQuery,
  type StaffConversationSummary,
} from '@ecomdy/contracts';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import { ObjectId } from 'mongodb';
import { can, type Action } from '../identity';
import { DomainError } from '../../shared/errors';
import { cursorPage } from '../../shared/cursor';
import { scopeOf, type Principal } from '../../shared/scope';
import type { ConversationRepository } from './domain';
import { handledByForScope, type ConversationMutation } from './domain';

const MESSAGE_LIMIT = 100;
const actionByMutation: Record<ConversationMutation['type'], Action> = {
  REPLY: 'REPLY',
  REQUEST_INFO: 'REQUEST_INFO',
  ADD_NOTE: 'ADD_NOTE',
  ASSIGN: 'ASSIGN',
  CHANGE_URGENCY: 'CHANGE_URGENCY',
  ESCALATE: 'ESCALATE',
  SEND_BACK: 'SEND_BACK',
  RESOLVE: 'RESOLVE',
  UNDO_RESOLVE: 'UNDO_RESOLVE',
};

function mapSummary(doc: ConversationDoc): StaffConversationSummary {
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    summary: doc.summary,
    customer: {
      email: doc.customer.email,
      knownAccount: doc.customer.knownAccount,
      productIds: doc.customer.productIds.map((id) => id.toHexString()),
      ...(doc.customer.accountId ? { accountId: doc.customer.accountId } : {}),
    },
    productId: doc.productId?.toHexString() ?? null,
    productName: doc.productName ?? null,
    partnerId: doc.partnerId?.toHexString() ?? null,
    partnerName: doc.partnerName ?? null,
    handledBy: doc.handledBy,
    escalation: doc.escalation
      ? {
          ...doc.escalation,
          agentId: doc.escalation.agentId.toHexString(),
          at: doc.escalation.at.toISOString(),
        }
      : null,
    entry: doc.entry,
    issueType: doc.issueType,
    status: doc.status,
    urgency: doc.urgency ?? 'NORMAL',
    replyTimeHours:
      doc.replyTimeHours ??
      (doc.urgency === 'URGENT' ? 1 : doc.urgency === 'LOW' ? 24 : 4),
    assigneeId: doc.assigneeId?.toHexString() ?? null,
    appealId: doc.appealId?.toHexString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function mapMessage(doc: MessageDoc): StaffConversationMessage {
  return {
    id: doc._id.toHexString(),
    conversationId: doc.conversationId.toHexString(),
    from: doc.from,
    text: doc.text,
    sentAt: doc.sentAt.toISOString(),
    ...(doc.agentId ? { agentId: doc.agentId.toHexString() } : {}),
    ...(doc.articleIds ? { articleIds: doc.articleIds } : {}),
  };
}

function mapNote(doc: MessageDoc): StaffInternalNote {
  if (!doc.agentId) throw new DomainError('INTERNAL_ERROR', 'Saved note has no author.');
  return {
    id: doc._id.toHexString(),
    conversationId: doc.conversationId.toHexString(),
    agentId: doc.agentId.toHexString(),
    text: doc.text,
    createdAt: doc.sentAt.toISOString(),
  };
}

export function createConversationsService(repository: ConversationRepository) {
  function detailsFor(doc: ConversationDoc): Promise<StaffConversationDetail> {
    return repository.listMessages(doc._id, MESSAGE_LIMIT).then(({ messages, hasMore }) => ({
      ...mapSummary(doc),
      messages: messages.map(mapMessage),
      messagesTruncated: hasMore,
    }));
  }

  return {
    async list(principal: Principal, query: StaffConversationQuery) {
      const scope = scopeOf(principal);
      if (
        !can(principal, 'READ', {
          kind: 'conversation',
          partnerId: scope.partnerId,
          handledBy: handledByForScope(scope),
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to read conversations.');

      let assigneeId: string | undefined;
      if (query.assignee === 'me') {
        if (principal.type !== 'STAFF')
          throw new DomainError('FORBIDDEN', 'Not allowed to use the current assignee filter.');
        assigneeId = principal.agentId;
      } else {
        assigneeId = query.assignee;
      }
      const filters = {
        limit: query.limit,
        cursor: query.cursor,
        status: query.status,
        handledBy: query.handledBy,
        urgency: query.urgency,
        productId: query.productId,
        partnerId: query.partnerId,
        escalated: query.escalated,
        unassigned: query.unassigned,
        appealsOnly: query.appealsOnly,
        q: query.q,
        ...(assigneeId ? { assigneeId } : {}),
      };
      const records = await repository.list(scope, filters);
      return cursorPage(records, query.limit, mapSummary);
    },

    async get(principal: Principal, id: string): Promise<StaffConversationDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const scope = scopeOf(principal);
      const doc = await repository.findVisible(scope, new ObjectId(parsedId.data));
      if (
        !doc ||
        !can(principal, 'READ', {
          kind: 'conversation',
          partnerId: doc.partnerId?.toHexString() ?? null,
          handledBy: doc.handledBy,
        })
      )
        throw new DomainError('NOT_FOUND', 'Conversation not found.');

      return detailsFor(doc);
    },

    async notes(principal: Principal, id: string): Promise<StaffInternalNote[]> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const scope = scopeOf(principal);
      const doc = await repository.findVisible(scope, new ObjectId(parsedId.data));
      if (
        !doc ||
        !can(principal, 'READ', {
          kind: 'conversation',
          partnerId: doc.partnerId?.toHexString() ?? null,
          handledBy: doc.handledBy,
        })
      )
        throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const notes = await repository.listNotes(scope, doc._id, MESSAGE_LIMIT);
      return notes.map(mapNote);
    },

    async mutate(
      principal: Principal,
      id: string,
      requestId: string | undefined,
      mutation: ConversationMutation,
    ): Promise<StaffConversationDetail | StaffInternalNote> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const scope = scopeOf(principal);
      const conversationId = new ObjectId(parsedId.data);
      const current = await repository.findVisible(scope, conversationId);
      if (
        !current ||
        !can(principal, 'READ', {
          kind: 'conversation',
          partnerId: current.partnerId?.toHexString() ?? null,
          handledBy: current.handledBy,
        })
      )
        throw new DomainError('NOT_FOUND', 'Conversation not found.');

      if (principal.type !== 'STAFF') throw new DomainError('FORBIDDEN', 'Not allowed.');
      const action = actionByMutation[mutation.type];
      const resource = {
        kind: 'conversation' as const,
        partnerId: current.partnerId?.toHexString() ?? null,
        handledBy: current.handledBy,
      };
      if (!can(principal, action, resource))
        throw new DomainError('FORBIDDEN', 'Not allowed to change this conversation.');
      if (
        mutation.type === 'ASSIGN' &&
        !can(principal, 'ASSIGN', {
          kind: 'staff-assignee',
          side: principal.side,
          partnerId: principal.partnerId,
        })
      )
        throw new DomainError('FORBIDDEN', 'Only an administrator can assign conversations.');
      if (mutation.type === 'ASSIGN' && mutation.assigneeId && !/^[a-f0-9]{24}$/.test(mutation.assigneeId))
        throw new DomainError('VALIDATION_FAILED', 'Invalid assignee id.');

      const actorId = objectIdSchema.safeParse(principal.agentId);
      if (!actorId.success) throw new DomainError('FORBIDDEN', 'Invalid staff identity.');
      const result = await repository.mutate(
        scope,
        conversationId,
        new ObjectId(actorId.data),
        requestId,
        mutation,
      );
      if (mutation.type === 'ADD_NOTE') {
        if (!result.note) throw new DomainError('INTERNAL_ERROR', 'Note was not saved.');
        return mapNote(result.note);
      }
      return detailsFor(result.conversation);
    },
  };
}
export type ConversationsService = ReturnType<typeof createConversationsService>;
