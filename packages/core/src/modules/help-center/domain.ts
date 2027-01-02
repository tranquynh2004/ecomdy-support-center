import type { HelpArticleSort, HelpCategoryGroup } from '@ecomdy/contracts';

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  group: HelpCategoryGroup;
}

export interface ArticleRecord {
  id: string;
  slug: string;
  categoryId: string;
  title: string;
  summary: string;
  updatedAt: Date;
  change: { kind: 'new' | 'updated'; note: string } | null;
  readMinutes?: number;
}

export interface Page {
  skip: number;
  limit: number;
}

export interface HelpCenterRepository {
  listCategories(): Promise<CategoryRecord[]>;
  countArticlesByCategory(): Promise<Map<string, number>>;
  listArticles(
    filter: Page & { categoryId?: string; sort: HelpArticleSort },
  ): Promise<ArticleRecord[]>;
  searchArticles(filter: Page & { categoryId?: string; text: string }): Promise<ArticleRecord[]>;
  findArticleBySlug(slug: string): Promise<(ArticleRecord & { body: string }) | null>;
  listRelated(categoryId: string, excludeId: string, limit: number): Promise<ArticleRecord[]>;
  submitFeedback(
    slug: string,
    voterHash: string,
    helpful: boolean,
    requestId?: string,
  ): Promise<{ articleId: string; helpful: boolean; recordedAt: Date }>;
}

const BLOCK_SYNONYMS = /\b(suspended|suspend|suspension|banned|disabled|restricted|locked)\b/g;

export function toSearchText(query: string): string {
  let text = query.toLowerCase();
  const saysBlocked =
    /\bsuspen(d|ded|sion)\b/.test(text) ||
    (/\baccounts?\b/.test(text) && /\b(banned|disabled|restricted|locked)\b/.test(text));
  if (saysBlocked) text = `${text.replace(BLOCK_SYNONYMS, ' ')} blocked`;
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
}
