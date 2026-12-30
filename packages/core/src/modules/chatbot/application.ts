import type {
  PaginationQuery,
  StaffBotAnswerInput,
  StaffBotAnswerPatch,
} from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { can } from '../identity';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import type { BotAnswerRepository } from './domain';

export function createBotAnswersService(repository: BotAnswerRepository, now: () => Date = () => new Date()) {
  const toDto = (record: Awaited<ReturnType<BotAnswerRepository['create']>>) => ({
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
    lastUsedAt: record.lastUsedAt?.toISOString() ?? null,
    technical: record.technical,
  });
  return {
    async matchPublic(question: string) {
      const normalize = (value: string) =>
        value
          .normalize('NFKD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, ' ')
          .trim();
      const query = normalize(question);
      if (!query) return null;
      const candidates = await repository.listPublicActive();
      const matches = candidates
        .flatMap((record) =>
          [record.question, ...record.alsoMatches]
            .map(normalize)
            .filter((keyword) => keyword.length >= 3 && query.includes(keyword))
            .map((keyword) => ({ record, score: keyword.length })),
        )
        .sort((left, right) => right.score - left.score);
      const match = matches[0]?.record;
      if (!match) return null;
      await repository.recordPublicUse(match._id, now());
      return {
        answer: match.answer,
        articleIds: match.articleIds,
        issueType: match.issueType,
      };
    },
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
      return cursorPage(records, query.limit, toDto);
    },
    async create(
      principal: Principal,
      input: StaffBotAnswerInput,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (principal.type !== 'STAFF' || !can(principal, 'CREATE', {
        kind: 'bot-answer',
        partnerId: scope.partnerId,
        technical: input.technical,
        active: true,
      }))
        throw new DomainError('FORBIDDEN', 'Not allowed to create bot answers.');
      return toDto(await repository.create(scope, input, principal.agentId, requestId));
    },
    async update(
      principal: Principal,
      id: string,
      patch: StaffBotAnswerPatch,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (principal.type !== 'STAFF' || !can(principal, 'UPDATE', {
        kind: 'bot-answer',
        partnerId: scope.partnerId,
        technical: patch.technical ?? false,
        active: patch.active ?? false,
      }))
        throw new DomainError('FORBIDDEN', 'Not allowed to update bot answers.');
      return toDto(
        await repository.update(scope, new ObjectId(id), patch, principal.agentId, requestId),
      );
    },
    async delete(principal: Principal, id: string, requestId?: string) {
      const scope = scopeOf(principal);
      if (principal.type !== 'STAFF' || !can(principal, 'DELETE', {
        kind: 'bot-answer',
        partnerId: scope.partnerId,
        technical: false,
        active: false,
      }))
        throw new DomainError('FORBIDDEN', 'Not allowed to delete bot answers.');
      await repository.delete(scope, new ObjectId(id), principal.agentId, requestId);
    },
  };
}
export type BotAnswersService = ReturnType<typeof createBotAnswersService>;
