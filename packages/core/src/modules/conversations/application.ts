import {
  objectIdSchema,
  type StaffConversationDetail,
  type StaffConversationMessage,
  type StaffConversationQuery,
  type StaffConversationSummary,
} from '@ecomdy/contracts';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import { ObjectId } from 'mongodb';
import { can } from '../identity';
import { DomainError } from '../../shared/errors';
import { cursorPage } from '../../shared/cursor';
import { scopeOf, type Principal } from '../../shared/scope';
import type { ConversationRepository } from './domain';
import { handledByForScope } from './domain';

const MESSAGE_LIMIT = 100;

function mapSummary(doc: ConversationDoc): StaffConversationSummary {
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    summary: doc.summary,
    customer: {
      email: doc.customer.email,
      knownAccount: doc.customer.knownAccount,
      ...(doc.customer.accountId ? { accountId: doc.customer.accountId } : {}),
    },
    productId: doc.productId?.toHexString() ?? null,
    partnerId: doc.partnerId?.toHexString() ?? null,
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

export function createConversationsService(repository: ConversationRepository) {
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

      const { messages, hasMore } = await repository.listMessages(doc._id, MESSAGE_LIMIT);
      return {
        ...mapSummary(doc),
        messages: messages.map(mapMessage),
        messagesTruncated: hasMore,
      };
    },
  };
}
export type ConversationsService = ReturnType<typeof createConversationsService>;
