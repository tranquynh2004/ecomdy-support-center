import { z } from 'zod';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';
import { issueTypeSchema } from '../enums';

export const commonIssuesPeriodSchema = z.enum(['week', 'month']);
export type CommonIssuesPeriod = z.infer<typeof commonIssuesPeriodSchema>;

export const staffCommonIssueSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  question: z.string().min(1),
  product: z.string().min(1),
  issueType: issueTypeSchema.nullable(),
  requests: z.number().int().nonnegative(),
  partnersAsking: z.number().int().nonnegative(),
  botRate: z.number().min(0).max(1),
});
export type StaffCommonIssue = z.infer<typeof staffCommonIssueSchema>;
export const staffCommonIssuesResponseSchema = dataEnvelope(
  z.object({
    issues: z.array(staffCommonIssueSchema),
    productNames: z.array(z.string()),
  }),
);

export const staffMostAskedItemSchema = z.object({
  id: z.string().min(1),
  scope: z.discriminatedUnion('side', [
    z.object({ side: z.literal('ecomdy') }),
    z.object({ side: z.literal('partner'), partnerId: z.string().regex(/^[a-f0-9]{24}$/) }),
  ]),
  question: z.string().min(1),
  issueType: issueTypeSchema.nullable(),
  productId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .nullable(),
  timesAsked: z.number().int().nonnegative(),
  timesThisWeek: z.number().int().nonnegative(),
  lastAskedAt: z.iso.datetime(),
  botAnswerId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .nullable(),
});
export type StaffMostAskedItem = z.infer<typeof staffMostAskedItemSchema>;
export const staffMostAskedQuerySchema = paginationQuerySchema;
export const staffMostAskedResponseSchema = listEnvelope(staffMostAskedItemSchema);

export const staffSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const staffSearchResultSchema = z.object({
  conversationId: z.string().regex(/^[a-f0-9]{24}$/),
  title: z.string(),
  summary: z.string().nullable(),
  productName: z.string().nullable(),
  customerEmail: z.string(),
  matchedText: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export const staffSearchResponseSchema = dataEnvelope(z.array(staffSearchResultSchema));
