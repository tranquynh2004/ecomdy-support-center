import type { StaffActivityItem } from '@ecomdy/contracts';
import type {
  ConversationUrgency,
  HandledBy,
  StaffConversationQuery,
  StaffConversationSummary,
} from '@ecomdy/contracts';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import type { ObjectId } from 'mongodb';
import type { Scope } from '../../shared/scope';

export type ConversationFilters = Omit<StaffConversationQuery, 'assignee'> & {
  assigneeId?: string;
};

export type ConversationMutation =
  | { type: 'REPLY'; text: string; solve: boolean }
  | { type: 'REQUEST_INFO'; text: string }
  | { type: 'ADD_NOTE'; text: string }
  | { type: 'ASSIGN'; assigneeId: string | null; reason?: string }
  | { type: 'CHANGE_URGENCY'; urgency: ConversationUrgency }
  | { type: 'ESCALATE'; note: string }
  | { type: 'SEND_BACK'; note: string }
  | { type: 'RESOLVE' }
  | { type: 'UNDO_RESOLVE' };

export interface CustomerConversationQuery {
  limit: number;
  cursor?: string;
}

export interface CommonIssueAggregate {
  product: string;
  issueType: StaffConversationSummary['issueType'];
  requests: number;
  partnerCount: number;
  botAnswered: number;
}

export interface MostAskedAggregate {
  question: string;
  issueType: StaffConversationSummary['issueType'];
  productId: ObjectId | null;
  timesAsked: number;
  timesThisWeek: number;
  lastAskedAt: Date;
}

export type CustomerConversationMutation =
  | {
      type: 'CREATE';
      text: string;
      articles?: MessageDoc['articles'];
      botAnswer: string | null;
      appealOffer: boolean;
    }
  | {
      type: 'SEND';
      conversationId: ObjectId;
      text: string;
      articles?: MessageDoc['articles'];
      botAnswer: string | null;
      appealOffer: boolean;
    }
  | { type: 'HANDOFF'; conversationId: ObjectId }
  | { type: 'RESOLVE'; conversationId: ObjectId }
  | {
      type: 'RATE';
      conversationId: ObjectId;
      stars: number;
      comment: string | null;
      done: boolean;
    };

export interface ConversationRepository {
  list(scope: Scope, filters: ConversationFilters): Promise<ConversationDoc[]>;
  findVisible(scope: Scope, id: ObjectId): Promise<ConversationDoc | null>;
  listMessages(
    conversationId: ObjectId,
    limit: number,
  ): Promise<{ messages: MessageDoc[]; hasMore: boolean }>;
  listSearchTexts(conversationIds: ObjectId[]): Promise<Map<string, string>>;
  createdSince(since: Date): Promise<Date[]>;
  listActivity(scope: Scope, limit: number): Promise<StaffActivityItem[]>;
  aggregateCommonIssues(since: Date): Promise<CommonIssueAggregate[]>;
  aggregateMostAsked(scope: Scope, since: Date, weekSince: Date): Promise<MostAskedAggregate[]>;
  listNotes(scope: Scope, conversationId: ObjectId, limit: number): Promise<MessageDoc[]>;
  mutate(
    scope: Scope,
    conversationId: ObjectId,
    actorId: ObjectId,
    requestId: string | undefined,
    mutation: ConversationMutation,
  ): Promise<{ conversation: ConversationDoc; note: MessageDoc | null }>;
  listCustomer(tokenHash: string, query: CustomerConversationQuery): Promise<ConversationDoc[]>;
  findCustomer(tokenHash: string, id: ObjectId): Promise<ConversationDoc | null>;
  hideCustomerConversation(
    tokenHash: string,
    conversationId: ObjectId,
    requestId?: string,
  ): Promise<void>;
  hideAllCustomerConversations(tokenHash: string, requestId?: string): Promise<void>;
  mutateCustomer(
    tokenHash: string,
    mutation: CustomerConversationMutation,
    requestId?: string,
  ): Promise<ConversationDoc>;
  attachCustomerAppeal(
    tokenHash: string,
    conversationId: ObjectId,
    appealId: ObjectId,
    requestId?: string,
  ): Promise<void>;
}

export function handledByForScope(scope: Scope): HandledBy {
  return scope.side === 'ECOMDY' ? 'ECOMDY' : 'PARTNER';
}
