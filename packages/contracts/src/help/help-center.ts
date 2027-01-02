import { z } from 'zod';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';

export const helpSlugSchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const helpCategoryGroupSchema = z.enum(['help', 'new_customer']);
export type HelpCategoryGroup = z.infer<typeof helpCategoryGroupSchema>;

export const helpArticleSortSchema = z.enum(['order', 'popular', 'updated']);
export type HelpArticleSort = z.infer<typeof helpArticleSortSchema>;

export const helpArticleChangeSchema = z.object({
  kind: z.enum(['new', 'updated']),
  note: z.string(),
});

export const helpCategorySchema = z.object({
  id: z.string(),
  slug: helpSlugSchema,
  name: z.string(),
  description: z.string(),
  group: helpCategoryGroupSchema,
  articleCount: z.number().int().nonnegative(),
});
export type HelpCategory = z.infer<typeof helpCategorySchema>;

export const helpArticleSummarySchema = z.object({
  id: z.string(),
  slug: helpSlugSchema,
  title: z.string(),
  summary: z.string(),
  category: z.object({ slug: helpSlugSchema, name: z.string() }),
  updatedAt: z.iso.datetime(),
  change: helpArticleChangeSchema.nullable(),
  readMinutes: z.number().int().positive().optional(),
});
export type HelpArticleSummary = z.infer<typeof helpArticleSummarySchema>;

export const helpArticleDetailSchema = helpArticleSummarySchema.extend({
  body: z.string(),
  related: z.array(helpArticleSummarySchema),
});
export type HelpArticleDetail = z.infer<typeof helpArticleDetailSchema>;

export const helpArticlesQuerySchema = paginationQuerySchema.extend({
  category: helpSlugSchema.optional(),
  sort: helpArticleSortSchema.default('order'),
});
export type HelpArticlesQuery = z.infer<typeof helpArticlesQuerySchema>;

export const helpSearchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(2).max(200),
  category: helpSlugSchema.optional(),
});
export type HelpSearchQuery = z.infer<typeof helpSearchQuerySchema>;

export const helpCategoriesResponseSchema = dataEnvelope(z.array(helpCategorySchema));
export const helpArticlesResponseSchema = listEnvelope(helpArticleSummarySchema);
export const helpArticleResponseSchema = dataEnvelope(helpArticleDetailSchema);
