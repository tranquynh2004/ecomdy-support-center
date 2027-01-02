import type { PaginationQuery, StaffBotAnswerInput, StaffBotAnswerPatch } from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { can } from '../identity';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import type { BotAnswerRepository } from './domain';

const MINIMUM_MATCH_SCORE = 0.65;
const MINIMUM_CANDIDATE_COVERAGE = 0.75;
const IGNORED_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'be',
  'been',
  'being',
  'can',
  'could',
  'do',
  'does',
  'did',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'please',
  'the',
  'this',
  'to',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'why',
  'would',
  'you',
  'your',
]);
const WORD_VARIANTS: Record<string, string> = {
  accounts: 'account',
  blocked: 'block',
  blocks: 'block',
  blocking: 'block',
  suspended: 'block',
  suspending: 'block',
  suspension: 'block',
  suspend: 'block',
};

function normalizeTokens(value: string): string[] {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !IGNORED_WORDS.has(token))
    .map((token) => WORD_VARIANTS[token] ?? token);
}

function scoreMatch(query: string[], candidate: string[]): number {
  const queryWords = new Set(query);
  const candidateWords = new Set(candidate);
  if (queryWords.size === 0 || candidateWords.size === 0) return 0;

  let sharedWords = 0;
  for (const word of queryWords) {
    if (candidateWords.has(word)) sharedWords += 1;
  }
  if (sharedWords === 1 && queryWords.size === 1 && candidateWords.size === 1) return 1;
  if (sharedWords < 2 || sharedWords / candidateWords.size < MINIMUM_CANDIDATE_COVERAGE) return 0;
  return (2 * sharedWords) / (queryWords.size + candidateWords.size);
}

export function createBotAnswersService(
  repository: BotAnswerRepository,
  now: () => Date = () => new Date(),
) {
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
    answerFromArticles(
      question: string,
      articles: readonly { title: string; summary: string }[],
    ): string | null {
      const query = normalizeTokens(question);
      const best = articles
        .map((article) => ({ article, score: scoreMatch(query, normalizeTokens(article.title)) }))
        .filter((match) => match.score >= MINIMUM_MATCH_SCORE)
        .sort((left, right) => right.score - left.score)[0];
      return best?.article.summary ?? null;
    },

    async matchPublic(question: string) {
      const query = normalizeTokens(question);
      if (query.length === 0) return null;
      const candidates = await repository.listPublicActive();
      const matches = candidates
        .map((record) => ({
          record,
          score: Math.max(
            ...[record.question, ...record.alsoMatches].map((candidate) =>
              scoreMatch(query, normalizeTokens(candidate)),
            ),
          ),
        }))
        .filter((match) => match.score >= MINIMUM_MATCH_SCORE)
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
    async create(principal: Principal, input: StaffBotAnswerInput, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'CREATE', {
          kind: 'bot-answer',
          partnerId: scope.partnerId,
          technical: input.technical,
          active: true,
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to create bot answers.');
      return toDto(await repository.create(scope, input, principal.agentId, requestId));
    },
    async update(principal: Principal, id: string, patch: StaffBotAnswerPatch, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'UPDATE', {
          kind: 'bot-answer',
          partnerId: scope.partnerId,
          technical: patch.technical ?? false,
          active: patch.active ?? false,
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to update bot answers.');
      return toDto(
        await repository.update(scope, new ObjectId(id), patch, principal.agentId, requestId),
      );
    },
    async delete(principal: Principal, id: string, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'DELETE', {
          kind: 'bot-answer',
          partnerId: scope.partnerId,
          technical: false,
          active: false,
        })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to delete bot answers.');
      await repository.delete(scope, new ObjectId(id), principal.agentId, requestId);
    },
  };
}
export type BotAnswersService = ReturnType<typeof createBotAnswersService>;
