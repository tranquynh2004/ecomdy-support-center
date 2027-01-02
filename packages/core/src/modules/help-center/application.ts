import type {
  HelpArticleDetail,
  HelpArticleSummary,
  HelpArticlesQuery,
  HelpCategory,
  HelpSearchQuery,
  PaginationMeta,
} from '@ecomdy/contracts';
import { DomainError } from '../../shared/errors';
import {
  toSearchText,
  type ArticleRecord,
  type CategoryRecord,
  type HelpCenterRepository,
} from './domain';

const MAX_OFFSET = 10_000;
const RELATED_LIMIT = 2;

export interface ArticlePage {
  data: HelpArticleSummary[];
  meta: PaginationMeta;
}

const encodeCursor = (offset: number) => Buffer.from(String(offset)).toString('base64url');

function decodeCursor(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  const offset = Number(Buffer.from(cursor, 'base64url').toString('utf8'));
  if (!Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET)
    throw new DomainError('VALIDATION_FAILED', 'Invalid cursor.');
  return offset;
}

function toSummary(article: ArticleRecord, categories: CategoryRecord[]): HelpArticleSummary {
  const category = categories.find((item) => item.id === article.categoryId);
  if (!category) throw new Error(`Article ${article.id} has no category.`);
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    summary: article.summary,
    category: { slug: category.slug, name: category.name },
    updatedAt: article.updatedAt.toISOString(),
    change: article.change,
    ...(article.readMinutes ? { readMinutes: article.readMinutes } : {}),
  };
}

export function createHelpCenterService(repository: HelpCenterRepository) {
  async function resolveCategory(slug: string | undefined) {
    const categories = await repository.listCategories();
    if (slug === undefined) return { categories, categoryId: undefined };
    const category = categories.find((item) => item.slug === slug);
    if (!category) throw new DomainError('NOT_FOUND', 'Category not found.');
    return { categories, categoryId: category.id };
  }

  function toPage(
    records: ArticleRecord[],
    categories: CategoryRecord[],
    skip: number,
    limit: number,
  ): ArticlePage {
    const hasMore = records.length > limit;
    return {
      data: records.slice(0, limit).map((record) => toSummary(record, categories)),
      meta: { hasMore, nextCursor: hasMore ? encodeCursor(skip + limit) : null },
    };
  }

  return {
    async submitFeedback(slug: string, voterHash: string, helpful: boolean, requestId?: string) {
      if (!(await repository.findArticleBySlug(slug)))
        throw new DomainError('NOT_FOUND', 'Article not found.');
      const feedback = await repository.submitFeedback(slug, voterHash, helpful, requestId);
      return {
        articleId: feedback.articleId,
        helpful: feedback.helpful,
        recordedAt: feedback.recordedAt.toISOString(),
      };
    },

    async listCategories(): Promise<HelpCategory[]> {
      const [categories, counts] = await Promise.all([
        repository.listCategories(),
        repository.countArticlesByCategory(),
      ]);
      return categories.map((category) => ({
        ...category,
        articleCount: counts.get(category.id) ?? 0,
      }));
    },

    async listArticles(query: HelpArticlesQuery): Promise<ArticlePage> {
      const skip = decodeCursor(query.cursor);
      const { categories, categoryId } = await resolveCategory(query.category);
      const records = await repository.listArticles({
        categoryId,
        sort: query.sort,
        skip,
        limit: query.limit + 1,
      });
      return toPage(records, categories, skip, query.limit);
    },

    async search(query: HelpSearchQuery): Promise<ArticlePage> {
      const skip = decodeCursor(query.cursor);
      const { categories, categoryId } = await resolveCategory(query.category);
      const text = toSearchText(query.q);
      const records = text
        ? await repository.searchArticles({ text, categoryId, skip, limit: query.limit + 1 })
        : [];
      return toPage(records, categories, skip, query.limit);
    },

    async getArticle(slug: string): Promise<HelpArticleDetail> {
      const article = await repository.findArticleBySlug(slug);
      if (!article) throw new DomainError('NOT_FOUND', 'Article not found.');
      const [categories, related] = await Promise.all([
        repository.listCategories(),
        repository.listRelated(article.categoryId, article.id, RELATED_LIMIT),
      ]);
      return {
        ...toSummary(article, categories),
        body: article.body,
        related: related.map((record) => toSummary(record, categories)),
      };
    },
  };
}
export type HelpCenterService = ReturnType<typeof createHelpCenterService>;
