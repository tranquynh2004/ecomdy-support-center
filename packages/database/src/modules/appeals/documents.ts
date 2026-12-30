import { z } from 'zod';
import { ObjectId } from 'mongodb';

export const ACCOUNT_BLOCKS = 'account_blocks';
export const APPEALS = 'appeals';

const objectIdSchema = z.instanceof(ObjectId);
const proofSchema = z.object({
  _id: objectIdSchema,
  fileName: z.string().min(1).max(160),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  sizeBytes: z.number().int().positive().max(2_000_000),
  contentBase64: z.string().min(1).max(2_700_000),
});

export const accountBlockDocSchema = z.object({
  _id: objectIdSchema,
  seedKey: z.string().min(1).nullable(),
  productId: objectIdSchema,
  partnerId: objectIdSchema.nullable(),
  customerEmail: z.email(),
  accountId: z.string().min(1).max(100),
  reason: z.string().min(1).max(2_000),
  blockedBy: z.enum(['ECOMDY', 'PARTNER']),
  blockedByAgentId: objectIdSchema.nullable(),
  blockedAt: z.date(),
  appealDeadline: z.date().nullable(),
});
export type AccountBlockDoc = z.infer<typeof accountBlockDocSchema>;

export const appealDocSchema = z.object({
  _id: objectIdSchema,
  seedKey: z.string().min(1).nullable(),
  blockId: objectIdSchema,
  conversationId: objectIdSchema,
  partnerId: objectIdSchema.nullable(),
  blockedBy: z.enum(['ECOMDY', 'PARTNER']),
  explanation: z.string().min(1).max(4_000),
  proof: z.array(proofSchema).max(3),
  contactEmail: z.email().optional(),
  status: z.enum(['SENT', 'IN_REVIEW', 'UNBLOCKED', 'KEPT_BLOCKED']),
  decisionReason: z.string().nullable(),
  decidedBy: objectIdSchema.nullable(),
  sentAt: z.date(),
  decidedAt: z.date().nullable(),
});
export type AppealDoc = z.infer<typeof appealDocSchema>;
