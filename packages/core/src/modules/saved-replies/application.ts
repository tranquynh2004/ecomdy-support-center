import type { PaginationQuery } from '@ecomdy/contracts';
import { can } from '../identity';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import type { SavedReplyRepository } from './domain';

export function createSavedRepliesService(repository: SavedReplyRepository) {
  return {
    async list(principal: Principal, query: PaginationQuery) {
      const scope = scopeOf(principal);
      if (!can(principal, 'READ', { kind: 'saved-reply', partnerId: scope.partnerId }))
        throw new DomainError('FORBIDDEN', 'Not allowed to read saved replies.');
      const records = await repository.list(scope, query);
      return cursorPage(records, query.limit, (record) => ({
        id: record._id.toHexString(),
        title: record.title,
        body: record.body,
        issueType: record.issueType,
        updatedAt: record.updatedAt.toISOString(),
      }));
    },
  };
}
export type SavedRepliesService = ReturnType<typeof createSavedRepliesService>;
