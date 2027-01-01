import { z } from 'zod';
import {
  conversationEntrySchema,
  conversationStatusSchema,
  conversationUrgencySchema,
  handledBySchema,
  issueTypeSchema,
} from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';

export const CONVERSATIONS = 'conversations';
export const MESSAGES = 'messages';

const objectIdSchema = z.instanceof(ObjectId);

export const conversationDocSchema = z.object({
  _id: objectIdSchema,
  seedKey: z.string().min(1),
  title: z.string().nullable(),
  summary: z.string().nullable(),
  customer: z.object({
    email: z.string(),
    knownAccount: z.boolean(),
    productIds: z.array(objectIdSchema),
    accountId: z.string().optional(),
  }),
  productId: objectIdSchema.nullable(),
  productName: z.string().nullable().optional(),
  partnerId: objectIdSchema.nullable(),
  partnerName: z.string().nullable().optional(),
  handledBy: handledBySchema,
  urgency: conversationUrgencySchema.optional(),
  replyTimeHours: z.number().int().positive().optional(),
  escalation: z
    .object({
      state: z.enum(['ESCALATED', 'SENT_BACK']),
      note: z.string(),
      agentId: objectIdSchema,
      at: z.date(),
    })
    .nullable(),
  entry: conversationEntrySchema,
  issueType: issueTypeSchema.nullable(),
  status: conversationStatusSchema,
  resolvedFromStatus: conversationStatusSchema.optional(),
  customerResolvedAt: z.date().nullable().optional(),
  version: z.number().int().nonnegative().optional(),
  customerTokenHash: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  customerHiddenAt: z.date().nullable().optional(),
  customerRating: z
    .object({
      stars: z.number().int().min(1).max(5),
      comment: z.string().nullable(),
      done: z.boolean(),
      submittedAt: z.date(),
    })
    .optional(),
  assigneeId: objectIdSchema.nullable(),
  appealId: objectIdSchema.nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type ConversationDoc = z.infer<typeof conversationDocSchema>;

export const messageDocSchema = z.object({
  _id: objectIdSchema,
  seedKey: z.string().min(1),
  conversationId: objectIdSchema,
  from: z.enum(['BOT', 'CUSTOMER', 'TEAM']),
  text: z.string(),
  sentAt: z.date(),
  agentId: objectIdSchema.optional(),
  articleIds: z.array(z.string()).optional(),
  articles: z.array(z.object({ id: z.string(), slug: z.string(), title: z.string() })).optional(),
  visibility: z.enum(['PUBLIC', 'INTERNAL']).optional(),
  authorSide: z.enum(['ECOMDY', 'PARTNER']).optional(),
  authorPartnerId: objectIdSchema.nullable().optional(),
});
export type MessageDoc = z.infer<typeof messageDocSchema>;
