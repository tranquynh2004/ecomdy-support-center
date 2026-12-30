import { z } from 'zod';
import { conversationStatusSchema } from '../enums';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';
import { customerAppealSummarySchema } from './customer-appeal';

export const customerChatEmptyInputSchema = z.object({}).strict();
export type CustomerChatEmptyInput = z.infer<typeof customerChatEmptyInputSchema>;

export const customerChatMessageInputSchema = z.object({
  text: z.string().trim().min(1).max(5_000),
});
export type CustomerChatMessageInput = z.infer<typeof customerChatMessageInputSchema>;

export const customerChatRatingInputSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2_000).nullable(),
  done: z.boolean(),
}).refine((rating) => rating.done || rating.stars <= 3);
export type CustomerChatRatingInput = z.infer<typeof customerChatRatingInputSchema>;

export const customerChatMessageSchema = z.object({
  id: z.string().min(1),
  from: z.enum(['BOT', 'CUSTOMER', 'TEAM']),
  text: z.string(),
  sentAt: z.iso.datetime(),
});
export type CustomerChatMessage = z.infer<typeof customerChatMessageSchema>;

export const customerChatRatingSchema = z.object({
  stars: z.number().int().min(1).max(5).nullable(),
  comment: z.string().nullable(),
  submittedAt: z.iso.datetime().nullable(),
  done: z.boolean(),
});

export const customerChatSummarySchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  title: z.string(),
  status: conversationStatusSchema,
  updatedAt: z.iso.datetime(),
});
export type CustomerChatSummary = z.infer<typeof customerChatSummarySchema>;

export const customerChatDetailSchema = customerChatSummarySchema.extend({
  createdAt: z.iso.datetime(),
  messages: z.array(customerChatMessageSchema),
  rating: customerChatRatingSchema,
  appeal: customerAppealSummarySchema.nullable(),
  appealOffer: z.boolean(),
});
export type CustomerChatDetail = z.infer<typeof customerChatDetailSchema>;

export const customerChatListQuerySchema = paginationQuerySchema;
export type CustomerChatListQuery = z.infer<typeof customerChatListQuerySchema>;
export const customerChatSessionResponseSchema = dataEnvelope(z.object({ ready: z.literal(true) }));
export const customerChatSummaryResponseSchema = listEnvelope(customerChatSummarySchema);
export const customerChatDetailResponseSchema = dataEnvelope(customerChatDetailSchema);

export const helpArticleFeedbackInputSchema = z.object({
  helpful: z.boolean(),
});
export type HelpArticleFeedbackInput = z.infer<typeof helpArticleFeedbackInputSchema>;

export const helpArticleFeedbackResponseSchema = dataEnvelope(
  z.object({
    articleId: z.string().min(1),
    helpful: z.boolean(),
    recordedAt: z.iso.datetime(),
  }),
);
