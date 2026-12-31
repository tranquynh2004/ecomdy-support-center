import {
  helpArticleResponseSchema,
  helpArticleFeedbackResponseSchema,
  helpArticlesResponseSchema,
  helpCategoriesResponseSchema,
  helpSlugSchema,
  type HelpArticleDetail,
  type HelpArticleSort,
  type HelpArticleSummary,
} from '@ecomdy/contracts';
import { ApiError, apiFetch } from './api-client';

const REVALIDATE_SECONDS = 300;
const MAX_PAGES = 10;

export async function getCategories() {
  const response = await apiFetch('/public/help/categories', helpCategoriesResponseSchema, {
    revalidate: REVALIDATE_SECONDS,
  });
  return response.data;
}

export async function listArticles(
  filter: { category?: string; sort?: HelpArticleSort } = {},
): Promise<HelpArticleSummary[]> {
  const articles: HelpArticleSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: '100', sort: filter.sort ?? 'order' });
    if (filter.category) params.set('category', filter.category);
    if (cursor) params.set('cursor', cursor);
    const response: { data: HelpArticleSummary[]; meta: { nextCursor: string | null } } =
      await apiFetch(`/public/help/articles?${params}`, helpArticlesResponseSchema, {
        revalidate: REVALIDATE_SECONDS,
      });
    articles.push(...response.data);
    cursor = response.meta.nextCursor;
    if (!cursor) break;
  }
  return articles;
}

export async function getArticle(slug: string): Promise<HelpArticleDetail | null> {
  if (!helpSlugSchema.safeParse(slug).success) return null;
  try {
    const response = await apiFetch(`/public/help/articles/${slug}`, helpArticleResponseSchema, {
      revalidate: REVALIDATE_SECONDS,
    });
    return response.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function searchArticles(
  query: string,
  options: { category?: string; limit?: number; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams({ q: query, limit: String(options.limit ?? 25) });
  if (options.category) params.set('category', options.category);
  return apiFetch(`/public/help/search?${params}`, helpArticlesResponseSchema, {
    signal: options.signal,
  });
}

export async function submitArticleFeedback(slug: string, helpful: boolean) {
  const response = await apiFetch(
    `/public/help/articles/${encodeURIComponent(slug)}/feedback`,
    helpArticleFeedbackResponseSchema,
    {
      method: 'POST',
      json: { helpful },
      idempotencyKey: crypto.randomUUID().replace(/-/g, ''),
    },
  );
  return response.data;
}
