import type { ObjectId } from 'mongodb';

export const HELP_CATEGORIES = 'categories';
export const HELP_ARTICLES = 'articles';
export const HELP_ARTICLE_FEEDBACK = 'help_article_feedback';

export interface HelpArticleFeedbackDoc {
  _id: ObjectId;
  articleId: string;
  voterHash: string;
  helpful: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface HelpCategoryDoc {
  _id: string;
  slug: string;
  name: string;
  description: string;
  group: 'help' | 'new_customer';
  order: number;
}

export interface HelpArticleDoc {
  _id: string;
  slug: string;
  categoryId: string;
  title: string;
  summary: string;
  body: string;
  status: 'DRAFT' | 'PUBLISHED';
  order: number;
  popularRank: number | null;
  updatedAt: Date;
  change: { kind: 'new' | 'updated'; note: string } | null;
}
