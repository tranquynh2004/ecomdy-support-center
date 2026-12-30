import type {
  PaginationQuery,
  StaffSavedReplyInput,
} from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { can } from '../identity';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import type { SavedReplyRepository } from './domain';

export function createSavedRepliesService(repository: SavedReplyRepository) {
  const toDto = (record: Awaited<ReturnType<SavedReplyRepository['create']>>) => ({
    id: record._id.toHexString(),
    title: record.title,
    body: record.body,
    issueType: record.issueType,
    updatedAt: record.updatedAt.toISOString(),
  });
  return {
    async list(principal: Principal, query: PaginationQuery) {
      const scope = scopeOf(principal);
      if (!can(principal, 'READ', { kind: 'saved-reply', partnerId: scope.partnerId }))
        throw new DomainError('FORBIDDEN', 'Not allowed to read saved replies.');
      const records = await repository.list(scope, query);
      return cursorPage(records, query.limit, toDto);
    },
    async create(principal: Principal, input: StaffSavedReplyInput, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'CREATE', { kind: 'saved-reply', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to create saved replies.');
      return toDto(await repository.create(scope, input, principal.agentId, requestId));
    },
    async update(
      principal: Principal,
      id: string,
      patch: Partial<StaffSavedReplyInput>,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'UPDATE', { kind: 'saved-reply', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to update saved replies.');
      return toDto(
        await repository.update(scope, new ObjectId(id), patch, principal.agentId, requestId),
      );
    },
    async delete(principal: Principal, id: string, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'DELETE', { kind: 'saved-reply', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to delete saved replies.');
      await repository.delete(scope, new ObjectId(id), principal.agentId, requestId);
    },
  };
}
export type SavedRepliesService = ReturnType<typeof createSavedRepliesService>;
