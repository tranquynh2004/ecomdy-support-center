import { z } from 'zod';
import {
  conversationEntrySchema,
  conversationStatusSchema,
  handledBySchema,
  issueTypeSchema,
} from '../enums';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/);

export const staffSavedReplySchema = z.object({
  id: objectIdSchema,
  title: z.string(),
  body: z.string(),
  issueType: issueTypeSchema.nullable(),
  updatedAt: z.iso.datetime(),
});
export type StaffSavedReply = z.infer<typeof staffSavedReplySchema>;

export const staffBotAnswerSchema = z.object({
  id: objectIdSchema,
  question: z.string(),
  alsoMatches: z.array(z.string()),
  answer: z.string(),
  articleIds: z.array(z.string()),
  issueType: issueTypeSchema.nullable(),
  active: z.boolean(),
  timesUsed: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
  productId: objectIdSchema.nullable(),
  fromConversationId: objectIdSchema.nullable(),
  lastUsedAt: z.iso.datetime().nullable(),
  technical: z.boolean(),
});
export type StaffBotAnswer = z.infer<typeof staffBotAnswerSchema>;

export const staffConversationQuerySchema = paginationQuerySchema.extend({
  status: conversationStatusSchema.optional(),
  assignee: z.union([z.literal('me'), objectIdSchema]).optional(),
  handledBy: handledBySchema.optional(),
  q: z.string().trim().min(2).max(200).optional(),
});
export type StaffConversationQuery = z.infer<typeof staffConversationQuerySchema>;

export const staffSavedRepliesQuerySchema = paginationQuerySchema;
export const staffBotAnswersQuerySchema = paginationQuerySchema;

export const staffConversationSummarySchema = z.object({
  id: objectIdSchema,
  title: z.string().nullable(),
  summary: z.string().nullable(),
  customer: z.object({
    email: z.string(),
    knownAccount: z.boolean(),
    accountId: z.string().optional(),
  }),
  productId: objectIdSchema.nullable(),
  partnerId: objectIdSchema.nullable(),
  handledBy: handledBySchema,
  escalation: z
    .object({
      state: z.enum(['ESCALATED', 'SENT_BACK']),
      note: z.string(),
      agentId: objectIdSchema,
      at: z.iso.datetime(),
    })
    .nullable(),
  entry: conversationEntrySchema,
  issueType: issueTypeSchema.nullable(),
  status: conversationStatusSchema,
  assigneeId: objectIdSchema.nullable(),
  appealId: objectIdSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type StaffConversationSummary = z.infer<typeof staffConversationSummarySchema>;

export const staffConversationMessageSchema = z.object({
  id: objectIdSchema,
  conversationId: objectIdSchema,
  from: z.enum(['BOT', 'CUSTOMER', 'TEAM']),
  text: z.string(),
  sentAt: z.iso.datetime(),
  agentId: objectIdSchema.optional(),
  articleIds: z.array(z.string()).optional(),
});
export type StaffConversationMessage = z.infer<typeof staffConversationMessageSchema>;

export const staffConversationDetailSchema = staffConversationSummarySchema.extend({
  messages: z.array(staffConversationMessageSchema),
  messagesTruncated: z.boolean(),
});
export type StaffConversationDetail = z.infer<typeof staffConversationDetailSchema>;

export const staffSavedRepliesResponseSchema = listEnvelope(staffSavedReplySchema);
export const staffBotAnswersResponseSchema = listEnvelope(staffBotAnswerSchema);
export const staffConversationsResponseSchema = listEnvelope(staffConversationSummarySchema);
export const staffConversationResponseSchema = dataEnvelope(staffConversationDetailSchema);
