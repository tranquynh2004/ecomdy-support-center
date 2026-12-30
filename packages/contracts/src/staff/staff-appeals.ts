import { z } from 'zod';
import { dataEnvelope, listEnvelope, paginationQuerySchema } from '../common/envelope';
import { staffConversationSummarySchema } from './staff-read';

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/);

export const staffAppealStatusSchema = z.enum([
  'SENT',
  'IN_REVIEW',
  'UNBLOCKED',
  'KEPT_BLOCKED',
]);

export const staffAccountBlockSchema = z.object({
  id: objectIdSchema,
  productId: objectIdSchema,
  partnerId: objectIdSchema.nullable(),
  customerEmail: z.string(),
  accountId: z.string(),
  reason: z.string(),
  blockedBy: z.enum(['ECOMDY', 'PARTNER']),
  blockedByAgentId: objectIdSchema.nullable(),
  blockedAt: z.iso.datetime(),
  appealDeadline: z.iso.datetime().nullable(),
});
export type StaffAccountBlock = z.infer<typeof staffAccountBlockSchema>;

export const staffAppealProofSchema = z.object({
  id: objectIdSchema,
  fileName: z.string(),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  sizeBytes: z.number().int().positive(),
  contentBase64: z.string(),
});

export const staffAppealSchema = z.object({
  id: objectIdSchema,
  blockId: objectIdSchema,
  conversationId: objectIdSchema,
  partnerId: objectIdSchema.nullable(),
  explanation: z.string(),
  proof: z.array(staffAppealProofSchema),
  contactEmail: z.email().optional(),
  status: staffAppealStatusSchema,
  decisionReason: z.string().nullable(),
  decidedBy: objectIdSchema.nullable(),
  sentAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
});
export type StaffAppeal = z.infer<typeof staffAppealSchema>;

export const staffAppealsQuerySchema = paginationQuerySchema.extend({
  status: staffAppealStatusSchema.optional(),
});
export type StaffAppealsQuery = z.infer<typeof staffAppealsQuerySchema>;
export const staffAppealsResponseSchema = listEnvelope(
  z.object({
    appeal: staffAppealSchema,
    block: staffAccountBlockSchema,
    conversation: staffConversationSummarySchema,
  }),
);
export const staffAppealResponseSchema = dataEnvelope(
  z.object({ appeal: staffAppealSchema, block: staffAccountBlockSchema }),
);

export const staffAppealDecisionSchema = z.discriminatedUnion('unblock', [
  z.object({ unblock: z.literal(true), note: z.string().trim().max(2_000).optional() }),
  z.object({ unblock: z.literal(false), reason: z.string().trim().min(1).max(2_000) }),
]);
export type StaffAppealDecision = z.infer<typeof staffAppealDecisionSchema>;
export const staffAppealDecisionResponseSchema = dataEnvelope(staffAppealSchema);
