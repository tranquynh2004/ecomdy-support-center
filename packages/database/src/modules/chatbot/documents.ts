import { issueTypeSchema } from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const BOT_ANSWERS = 'bot_answers';

export const botAnswerDocSchema = z.object({
  _id: z.instanceof(ObjectId),
  seedKey: z.string().min(1).nullable(),
  partnerId: z.instanceof(ObjectId).nullable(),
  productId: z.instanceof(ObjectId).nullable(),
  question: z.string(),
  alsoMatches: z.array(z.string()),
  answer: z.string(),
  articleIds: z.array(z.string()),
  issueType: issueTypeSchema.nullable(),
  active: z.boolean(),
  timesUsed: z.number().int().nonnegative(),
  updatedAt: z.date(),
  fromConversationId: z.instanceof(ObjectId).nullable(),
  lastUsedAt: z.date().nullable(),
  technical: z.boolean(),
});
export type BotAnswerDoc = z.infer<typeof botAnswerDocSchema>;
