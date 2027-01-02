import {
  objectIdSchema,
  type StaffInternalNote,
  type StaffConversationDetail,
  type StaffConversationMessage,
  type StaffConversationQuery,
  type StaffConversationSummary,
  type CustomerChatArticle,
  type CustomerChatDetail,
  type CustomerChatSummary,
  type CommonIssuesPeriod,
  type IssueType,
  type StaffMostAskedItem,
} from '@ecomdy/contracts';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import { ObjectId } from 'mongodb';
import { createHash } from 'node:crypto';
import { can, type Action } from '../identity';
import { DomainError } from '../../shared/errors';
import { cursorPage } from '../../shared/cursor';
import { scopeOf, type Principal } from '../../shared/scope';
import type { ConversationRepository } from './domain';
import {
  handledByForScope,
  type ConversationMutation,
  type CustomerConversationQuery,
} from './domain';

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

function mapSummary(doc: ConversationDoc, searchText = ''): StaffConversationSummary {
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
    customerResolvedAt: doc.customerResolvedAt?.toISOString() ?? null,
    urgency: doc.urgency ?? 'NORMAL',
    replyTimeHours:
      doc.replyTimeHours ?? (doc.urgency === 'URGENT' ? 1 : doc.urgency === 'LOW' ? 24 : 4),
    assigneeId: doc.assigneeId?.toHexString() ?? null,
    appealId: doc.appealId?.toHexString() ?? null,
    searchText,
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

function mapCustomerSummary(doc: ConversationDoc): CustomerChatSummary {
  return {
    id: doc._id.toHexString(),
    title: doc.title ?? '',
    status: doc.status === 'SOLVED' || doc.status === 'CLOSED' ? doc.status : 'OPEN',
    updatedAt: doc.updatedAt.toISOString(),
    waitingForTeam: doc.status === 'WAITING_FOR_TEAM',
  };
}

export function startOfWeek(now: Date): Date {
  const offset = 7 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday) -
      offset,
  );
}

export function createConversationsService(repository: ConversationRepository) {
  const commonIssueText: Record<IssueType, { topic: string; question: string }> = {
    PAYMENT: { topic: 'Payment support', question: 'How can I resolve a payment issue?' },
    AD_ACCOUNT: { topic: 'Ad account support', question: 'How can I resolve an ad account issue?' },
    ACCOUNT_BLOCKED: {
      topic: 'Blocked account review',
      question: 'How can I appeal an account block?',
    },
    GENERAL: { topic: 'General support', question: 'How can I get help with this product?' },
    PRE_SALES: { topic: 'Pre-sales support', question: 'What should I know before buying?' },
  };
  async function commonIssues(principal: Principal, period: CommonIssuesPeriod, now = new Date()) {
    if (!can(principal, 'READ', { kind: 'common-issues', partnerId: null }))
      throw new DomainError('FORBIDDEN', 'Common issues are available to Ecomdy staff only.');
    const since =
      period === 'week' ? startOfWeek(now) : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [groups, created] = await Promise.all([
      repository.aggregateCommonIssues(since),
      repository.createdSince(since),
    ]);
    const issues = groups.map((group) => {
      const type = group.issueType ?? 'GENERAL';
      const labels = commonIssueText[type];
      return {
        id: `${type.toLowerCase()}:${group.product.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        topic: `${group.product}: ${labels.topic}`,
        question: labels.question,
        product: group.product,
        issueType: type,
        requests: group.requests,
        partnersAsking: group.partnerCount,
        botRate: group.requests === 0 ? 0 : group.botAnswered / group.requests,
      };
    });
    return {
      createdAt: created.map((date) => date.toISOString()),
      issues,
      productNames: [...new Set(issues.map((issue) => issue.product))].sort((a, b) =>
        a.localeCompare(b),
      ),
    };
  }
  async function listMostAsked(
    principal: Principal,
    now = new Date(),
  ): Promise<StaffMostAskedItem[]> {
    const scope = scopeOf(principal);
    if (
      !can(principal, 'READ', {
        kind: 'conversation',
        partnerId: scope.partnerId,
        handledBy: handledByForScope(scope),
      })
    )
      throw new DomainError('FORBIDDEN', 'Not allowed to read customer questions.');
    const weekSince = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthSince = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const items = await repository.aggregateMostAsked(scope, monthSince, weekSince);
    return items.map((item) => ({
      id: createHash('sha256')
        .update(
          `${item.productId?.toHexString() ?? 'none'}:${item.issueType ?? 'none'}:${item.question}`,
        )
        .digest('hex')
        .slice(0, 24),
      scope:
        scope.side === 'ECOMDY'
          ? { side: 'ecomdy' as const }
          : { side: 'partner' as const, partnerId: scope.partnerId! },
      question: item.question,
      issueType: item.issueType,
      productId: item.productId?.toHexString() ?? null,
      timesAsked: item.timesAsked,
      timesThisWeek: item.timesThisWeek,
      lastAskedAt: item.lastAskedAt.toISOString(),
      botAnswerId: null,
    }));
  }
  function detailsFor(doc: ConversationDoc): Promise<StaffConversationDetail> {
    return repository.listMessages(doc._id, MESSAGE_LIMIT).then(({ messages, hasMore }) => {
      const visibleMessages = messages.filter((message) => message.visibility !== 'INTERNAL');
      return {
        ...mapSummary(doc),
        messages: visibleMessages.map(mapMessage),
        messagesTruncated: hasMore,
      };
    });
  }

  async function customerDetailsFor(doc: ConversationDoc): Promise<CustomerChatDetail> {
    const { messages } = await repository.listMessages(doc._id, MESSAGE_LIMIT);
    return {
      ...mapCustomerSummary(doc),
      createdAt: doc.createdAt.toISOString(),
      messages: messages
        .filter((message) => message.visibility !== 'INTERNAL')
        .map((message) => ({
          id: message._id.toHexString(),
          from: message.from === 'CUSTOMER' ? 'CUSTOMER' : 'BOT',
          text: message.text,
          sentAt: message.sentAt.toISOString(),
          ...(message.articles?.length ? { articles: message.articles } : {}),
        })),
      rating: doc.customerRating
        ? {
            stars: doc.customerRating.stars,
            comment: doc.customerRating.comment,
            submittedAt: doc.customerRating.submittedAt.toISOString(),
            done: doc.customerRating.done,
          }
        : { stars: null, comment: null, submittedAt: null, done: false },
      appeal: null,
      appealOffer: doc.issueType === 'ACCOUNT_BLOCKED',
    };
  }

  return {
    commonIssues,
    async listActivity(principal: Principal, limit: number) {
      const scope = scopeOf(principal);
      if (
        !can(principal, 'READ', {
          kind: 'conversation',
          partnerId: scope.partnerId,
          handledBy: handledByForScope(scope),
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to read activity.');
      return repository.listActivity(scope, limit);
    },
    listMostAsked,

    async listCustomer(tokenHash: string, query: CustomerConversationQuery) {
      const docs = await repository.listCustomer(tokenHash, query);
      return cursorPage(docs, query.limit, mapCustomerSummary);
    },

    async hideCustomerConversation(
      tokenHash: string,
      id: string,
      requestId?: string,
    ): Promise<void> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      await repository.hideCustomerConversation(tokenHash, new ObjectId(parsedId.data), requestId);
    },

    async hideAllCustomerConversations(tokenHash: string, requestId?: string): Promise<void> {
      await repository.hideAllCustomerConversations(tokenHash, requestId);
    },

    async getCustomer(tokenHash: string, id: string): Promise<CustomerChatDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const doc = await repository.findCustomer(tokenHash, new ObjectId(parsedId.data));
      if (!doc) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      return customerDetailsFor(doc);
    },

    async attachCustomerAppeal(
      tokenHash: string,
      conversationId: string,
      appealId: string,
      requestId?: string,
    ): Promise<void> {
      const parsedConversationId = objectIdSchema.safeParse(conversationId);
      const parsedAppealId = objectIdSchema.safeParse(appealId);
      if (!parsedConversationId.success || !parsedAppealId.success)
        throw new DomainError('NOT_FOUND', 'Conversation not found.');
      await repository.attachCustomerAppeal(
        tokenHash,
        new ObjectId(parsedConversationId.data),
        new ObjectId(parsedAppealId.data),
        requestId,
      );
    },

    async applyAppealDecision(
      principal: Principal,
      conversationId: string,
      appealId: string,
      text: string,
      requestId?: string,
    ): Promise<void> {
      const current = await this.get(principal, conversationId);
      if (current.appealId !== appealId)
        throw new DomainError('CONFLICT', 'The appeal is not attached to this conversation.');
      if (current.status === 'SOLVED' || current.status === 'CLOSED') return;
      await this.mutate(principal, conversationId, requestId, {
        type: 'REPLY',
        text,
        solve: true,
      });
    },

    async startCustomer(
      tokenHash: string,
      text: string,
      botAnswer: string | null,
      appealOffer: boolean,
      requestId?: string,
      articles: CustomerChatArticle[] = [],
    ): Promise<CustomerChatDetail> {
      const doc = await repository.mutateCustomer(
        tokenHash,
        { type: 'CREATE', text, botAnswer, appealOffer, articles },
        requestId,
      );
      return customerDetailsFor(doc);
    },

    async sendCustomer(
      tokenHash: string,
      id: string,
      text: string,
      botAnswer: string | null,
      appealOffer: boolean,
      requestId?: string,
      articles: CustomerChatArticle[] = [],
    ): Promise<CustomerChatDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const doc = await repository.mutateCustomer(
        tokenHash,
        {
          type: 'SEND',
          conversationId: new ObjectId(parsedId.data),
          text,
          botAnswer,
          appealOffer,
          articles,
        },
        requestId,
      );
      return customerDetailsFor(doc);
    },

    async handoffCustomer(
      tokenHash: string,
      id: string,
      requestId?: string,
    ): Promise<CustomerChatDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const doc = await repository.mutateCustomer(
        tokenHash,
        { type: 'HANDOFF', conversationId: new ObjectId(parsedId.data) },
        requestId,
      );
      return customerDetailsFor(doc);
    },

    async resolveCustomer(
      tokenHash: string,
      id: string,
      requestId?: string,
    ): Promise<CustomerChatDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const doc = await repository.mutateCustomer(
        tokenHash,
        { type: 'RESOLVE', conversationId: new ObjectId(parsedId.data) },
        requestId,
      );
      return customerDetailsFor(doc);
    },

    async rateCustomer(
      tokenHash: string,
      id: string,
      rating: { stars: number; comment: string | null; done: boolean },
      requestId?: string,
    ): Promise<CustomerChatDetail> {
      const parsedId = objectIdSchema.safeParse(id);
      if (!parsedId.success) throw new DomainError('NOT_FOUND', 'Conversation not found.');
      const doc = await repository.mutateCustomer(
        tokenHash,
        { type: 'RATE', conversationId: new ObjectId(parsedId.data), ...rating },
        requestId,
      );
      return customerDetailsFor(doc);
    },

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
      const searchTexts = await repository.listSearchTexts(records.map((record) => record._id));
      return cursorPage(records, query.limit, (record) =>
        mapSummary(record, searchTexts.get(record._id.toHexString()) ?? ''),
      );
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
      if (
        mutation.type === 'ASSIGN' &&
        mutation.assigneeId &&
        !/^[a-f0-9]{24}$/.test(mutation.assigneeId)
      )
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
