import { issueTypeSchema } from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const SAVED_REPLIES = 'saved_replies';

export const savedReplyDocSchema = z.object({
  _id: z.instanceof(ObjectId),
  seedKey: z.string().min(1).nullable(),
  partnerId: z.instanceof(ObjectId).nullable(),
  title: z.string(),
  body: z.string(),
  issueType: issueTypeSchema.nullable(),
  updatedAt: z.date(),
});
export type SavedReplyDoc = z.infer<typeof savedReplyDocSchema>;
