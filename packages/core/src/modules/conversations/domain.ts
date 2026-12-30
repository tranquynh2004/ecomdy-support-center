import type { HandledBy, StaffConversationQuery } from '@ecomdy/contracts';
import type { ConversationDoc, MessageDoc } from '@ecomdy/database';
import type { ObjectId } from 'mongodb';
import type { Scope } from '../../shared/scope';

export type ConversationFilters = Omit<StaffConversationQuery, 'assignee'> & {
  assigneeId?: string;
};

export interface ConversationRepository {
  list(scope: Scope, filters: ConversationFilters): Promise<ConversationDoc[]>;
  findVisible(scope: Scope, id: ObjectId): Promise<ConversationDoc | null>;
  listMessages(
    conversationId: ObjectId,
    limit: number,
  ): Promise<{ messages: MessageDoc[]; hasMore: boolean }>;
}

export function handledByForScope(scope: Scope): HandledBy {
  return scope.side === 'ECOMDY' ? 'ECOMDY' : 'PARTNER';
}
