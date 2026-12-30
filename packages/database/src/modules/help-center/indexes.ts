import type { IndexSpec } from '../../indexes';
import { HELP_ARTICLES, HELP_ARTICLE_FEEDBACK, HELP_CATEGORIES } from './documents';

export const helpCenterIndexes: readonly IndexSpec[] = [
  {
    collection: HELP_CATEGORIES,
    keys: { slug: 1 },
    options: { name: 'slug_unique', unique: true },
  },
  { collection: HELP_CATEGORIES, keys: { order: 1 }, options: { name: 'order' } },
  { collection: HELP_ARTICLES, keys: { slug: 1 }, options: { name: 'slug_unique', unique: true } },
  {
    collection: HELP_ARTICLES,
    keys: { status: 1, categoryId: 1, order: 1 },
    options: { name: 'status_category_order' },
  },
  {
    collection: HELP_ARTICLES,
    keys: { status: 1, popularRank: 1 },
    options: { name: 'status_popularRank' },
  },
  {
    collection: HELP_ARTICLES,
    keys: { status: 1, updatedAt: -1 },
    options: { name: 'status_updatedAt' },
  },
  {
    collection: HELP_ARTICLES,
    keys: { title: 'text', summary: 'text', body: 'text' },
    options: {
      name: 'article_text',
      weights: { title: 10, summary: 5, body: 1 },
      default_language: 'english',
    },
  },
  {
    collection: HELP_ARTICLE_FEEDBACK,
    keys: { articleId: 1, voterHash: 1 },
    options: { name: 'article_voter_unique', unique: true },
  },
  {
    collection: HELP_ARTICLE_FEEDBACK,
    keys: { articleId: 1, updatedAt: -1 },
    options: { name: 'article_feedback_updated' },
  },
];
