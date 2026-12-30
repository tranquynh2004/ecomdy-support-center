import { z } from 'zod';
import {
  conversationEntrySchema,
  conversationStatusSchema,
  conversationUrgencySchema,
  handledBySchema,
  issueTypeSchema,
} from '../enums';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/);
const queryBooleanSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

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
  status: z
    .union([conversationStatusSchema, z.array(conversationStatusSchema).min(1).max(6)])
    .optional(),
  assignee: z.union([z.literal('me'), objectIdSchema]).optional(),
  handledBy: handledBySchema.optional(),
  urgency: conversationUrgencySchema.optional(),
  productId: objectIdSchema.optional(),
  partnerId: objectIdSchema.optional(),
  escalated: queryBooleanSchema.optional(),
  unassigned: queryBooleanSchema.optional(),
  appealsOnly: queryBooleanSchema.optional(),
  q: z.string().trim().min(2).max(200).optional(),
});
export type StaffConversationQuery = z.infer<typeof staffConversationQuerySchema>;

export const staffConversationTextSchema = z.object({
  text: z.string().trim().min(1).max(10_000),
});

export const staffConversationReplySchema = staffConversationTextSchema.extend({
  solve: z.boolean().default(false),
});

export const staffConversationAssigneeSchema = z.object({
  assigneeId: objectIdSchema.nullable(),
  reason: z.string().trim().min(1).max(500).optional(),
});

export const staffConversationUrgencySchema = z.object({
  urgency: conversationUrgencySchema,
});

export const staffSavedRepliesQuerySchema = paginationQuerySchema;
export const staffBotAnswersQuerySchema = paginationQuerySchema;

export const staffConversationSummarySchema = z.object({
  id: objectIdSchema,
  title: z.string().nullable(),
  summary: z.string().nullable(),
  customer: z.object({
    email: z.string(),
    knownAccount: z.boolean(),
    productIds: z.array(objectIdSchema),
    accountId: z.string().optional(),
  }),
  productId: objectIdSchema.nullable(),
  productName: z.string().nullable(),
  partnerId: objectIdSchema.nullable(),
  partnerName: z.string().nullable(),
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
  urgency: conversationUrgencySchema,
  replyTimeHours: z.number().int().positive().max(1000),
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

export const staffInternalNoteSchema = z.object({
  id: objectIdSchema,
  conversationId: objectIdSchema,
  agentId: objectIdSchema,
  text: z.string(),
  createdAt: z.iso.datetime(),
});
export type StaffInternalNote = z.infer<typeof staffInternalNoteSchema>;
export const staffInternalNotesResponseSchema = listEnvelope(staffInternalNoteSchema);
export const staffInternalNoteResponseSchema = dataEnvelope(staffInternalNoteSchema);

export const staffTeamMemberSchema = z.object({
  id: objectIdSchema,
  email: z.string(),
  displayName: z.string().min(1),
  role: z.enum(['ADMIN', 'AGENT']),
  side: z.enum(['ECOMDY', 'PARTNER']),
  partnerId: objectIdSchema.nullable(),
});
export type StaffTeamMember = z.infer<typeof staffTeamMemberSchema>;
export const staffTeamResponseSchema = listEnvelope(staffTeamMemberSchema);
