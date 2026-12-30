import type { IssueType, PaginationQuery } from '@ecomdy/contracts';
import type { ObjectId } from 'mongodb';
import type { Scope } from '../../shared/scope';

export interface BotAnswerRecord {
  _id: ObjectId;
  partnerId: string | null;
  question: string;
  alsoMatches: string[];
  answer: string;
  articleIds: string[];
  issueType: IssueType | null;
  active: boolean;
  timesUsed: number;
  updatedAt: Date;
  productId: string | null;
  fromConversationId: string | null;
  lastUsedAt: Date | null;
  technical: boolean;
}

export interface BotAnswerRepository {
  list(scope: Scope, query: PaginationQuery): Promise<BotAnswerRecord[]>;
}
