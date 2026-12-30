import type { ObjectId } from 'mongodb';
import type { IssueType, PaginationQuery, StaffSavedReplyInput } from '@ecomdy/contracts';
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
  create(
    scope: Scope,
    input: StaffSavedReplyInput,
    actorId: string,
    requestId?: string,
  ): Promise<SavedReplyRecord>;
  update(
    scope: Scope,
    id: ObjectId,
    patch: Partial<StaffSavedReplyInput>,
    actorId: string,
    requestId?: string,
  ): Promise<SavedReplyRecord>;
  delete(scope: Scope, id: ObjectId, actorId: string, requestId?: string): Promise<void>;
}
