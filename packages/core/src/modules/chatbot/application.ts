import type { PaginationQuery } from '@ecomdy/contracts';
import { can } from '../identity';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import type { BotAnswerRepository } from './domain';

export function createBotAnswersService(repository: BotAnswerRepository) {
  return {
    async list(principal: Principal, query: PaginationQuery) {
      const scope = scopeOf(principal);
      const canReadOwn = can(principal, 'READ', {
        kind: 'bot-answer',
        partnerId: scope.partnerId,
        technical: false,
        active: false,
      });
      const canReadTechnical = can(principal, 'READ', {
        kind: 'bot-answer',
        partnerId: null,
        technical: true,
        active: true,
      });
      if (!canReadOwn && !canReadTechnical)
        throw new DomainError('FORBIDDEN', 'Not allowed to read bot answers.');
      const records = await repository.list(scope, query);
      return cursorPage(records, query.limit, (record) => ({
        id: record._id.toHexString(),
        question: record.question,
        alsoMatches: record.alsoMatches,
        answer: record.answer,
        articleIds: record.articleIds,
        issueType: record.issueType,
        active: record.active,
        timesUsed: record.timesUsed,
        updatedAt: record.updatedAt.toISOString(),
        productId: record.productId,
        fromConversationId: record.fromConversationId,
        lastUsedAt: record.lastUsedAt,
        technical: record.technical,
      }));
    },
  };
}
export type BotAnswersService = ReturnType<typeof createBotAnswersService>;
