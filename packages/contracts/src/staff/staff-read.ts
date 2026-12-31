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
export const staffSavedReplyMutationResponseSchema = dataEnvelope(staffSavedReplySchema);
export const staffBotAnswerMutationResponseSchema = dataEnvelope(staffBotAnswerSchema);
export const staffDeleteResultSchema = dataEnvelope(z.object({ id: objectIdSchema }));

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

export const staffSavedReplyInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(10_000),
  issueType: issueTypeSchema.nullable(),
});
export type StaffSavedReplyInput = z.infer<typeof staffSavedReplyInputSchema>;
export const staffBotAnswerInputSchema = z.object({
  question: z.string().trim().min(1).max(500),
  alsoMatches: z.array(z.string().trim().min(1).max(200)).max(30),
  answer: z.string().trim().min(1).max(10_000),
  articleIds: z.array(z.string().trim().min(1).max(200)).max(100),
  issueType: issueTypeSchema.nullable(),
  productId: objectIdSchema.nullable(),
  fromConversationId: objectIdSchema.nullable().optional(),
  technical: z.boolean().default(false),
});
export type StaffBotAnswerInput = z.infer<typeof staffBotAnswerInputSchema>;
export const staffBotAnswerPatchSchema = staffBotAnswerInputSchema.partial().extend({
  active: z.boolean().optional(),
});
export type StaffBotAnswerPatch = z.infer<typeof staffBotAnswerPatchSchema>;

export const staffUrgencyRuleInputSchema = z.object({
  category: z.enum(['payment', 'balance', 'accounts', 'ads', 'other']),
  text: z.string().trim().min(1).max(200),
  urgency: z.enum(['urgent', 'normal', 'low']),
  examples: z.array(z.string().trim().min(1).max(200)).max(3).default([]),
});
export type StaffUrgencyRuleInput = z.infer<typeof staffUrgencyRuleInputSchema>;
export const staffUrgencyRuleSchema = staffUrgencyRuleInputSchema.extend({
  id: objectIdSchema,
  replyHours: z.number().int().min(1).max(80),
  updatedAt: z.iso.datetime(),
});
export type StaffUrgencyRule = z.infer<typeof staffUrgencyRuleSchema>;
export const staffUrgencyRulesQuerySchema = paginationQuerySchema;
export const staffUrgencyRulesResponseSchema = listEnvelope(staffUrgencyRuleSchema);
export const staffUrgencyRuleResponseSchema = dataEnvelope(staffUrgencyRuleSchema);

export const staffTeamSettingsSchema = z.object({
  replyHours: z.object({
    urgent: z.number().int().min(1).max(80),
    normal: z.number().int().min(1).max(80),
    low: z.number().int().min(1).max(80),
  }),
  rules: z.object({
    pings: z.object({
      newRequest: z.boolean(),
      customerReplied: z.boolean(),
      sentBack: z.boolean(),
      escalatedIn: z.boolean(),
    }),
    pingWho: z.enum(['owner', 'team']),
    autoEscalate: z.boolean(),
    autoEscalateHours: z.number().int().min(1).max(80),
    whoCanEscalate: z.enum(['admins', 'everyone']),
  }),
  chatbot: z.object({
    greeting: z.string().trim().min(1).max(500),
    tone: z.enum(['friendly', 'professional']),
    replyInCustomerLanguage: z.boolean(),
    questionLimit: z.number().int().min(3).max(30),
    handOverWhen: z.object({
      asksForPerson: z.boolean(),
      urgentRule: z.boolean(),
      seemsUpset: z.boolean(),
    }),
    outsideHoursMessage: z.string().trim().min(1).max(2000),
    onlyFromKnowledge: z.boolean(),
    alwaysHandOverTopics: z.array(z.string().trim().min(1).max(120)).max(30),
    askRatingWhenSolved: z.boolean(),
    askEmail: z.enum(['handover', 'start']),
  }),
});
export const staffTeamSettingsPatchSchema = staffTeamSettingsSchema.partial().refine(
  (patch) => Object.keys(patch).length > 0,
  'At least one settings section is required.',
);
export type StaffTeamSettings = z.infer<typeof staffTeamSettingsSchema>;
export type StaffTeamSettingsPatch = z.infer<typeof staffTeamSettingsPatchSchema>;
export const staffTeamSettingsResponseSchema = dataEnvelope(staffTeamSettingsSchema);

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
  customerResolvedAt: z.iso.datetime().nullable().optional(),
  searchText: z.string().default(''),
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
