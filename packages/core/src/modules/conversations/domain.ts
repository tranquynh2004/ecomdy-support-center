import type { ConversationUrgency, HandledBy, StaffConversationQuery } from '@ecomdy/contracts';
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

export interface ConversationRepository {
  list(scope: Scope, filters: ConversationFilters): Promise<ConversationDoc[]>;
  findVisible(scope: Scope, id: ObjectId): Promise<ConversationDoc | null>;
  listMessages(
    conversationId: ObjectId,
    limit: number,
  ): Promise<{ messages: MessageDoc[]; hasMore: boolean }>;
  listNotes(
    scope: Scope,
    conversationId: ObjectId,
    limit: number,
  ): Promise<MessageDoc[]>;
  mutate(
    scope: Scope,
    conversationId: ObjectId,
    actorId: ObjectId,
    requestId: string | undefined,
    mutation: ConversationMutation,
  ): Promise<{ conversation: ConversationDoc; note: MessageDoc | null }>;
}

export function handledByForScope(scope: Scope): HandledBy {
  return scope.side === 'ECOMDY' ? 'ECOMDY' : 'PARTNER';
}
