import type { ObjectId } from 'mongodb';
import type { IssueType, PaginationQuery } from '@ecomdy/contracts';
import type { Scope } from '../../shared/scope';

export interface SavedReplyRecord {
  _id: ObjectId;
  partnerId: string | null;
  title: string;
  body: string;
  issueType: IssueType | null;
  updatedAt: Date;
}

export interface SavedReplyRepository {
  list(scope: Scope, query: PaginationQuery): Promise<SavedReplyRecord[]>;
}
