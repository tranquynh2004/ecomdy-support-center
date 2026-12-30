import { z } from 'zod';
import { dataEnvelope } from '../common/envelope';
const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/);

const proofMimeTypeSchema = z.enum(['application/pdf', 'image/jpeg', 'image/png']);

export const customerAppealLookupInputSchema = z.object({
  accountId: z.string().trim().min(1).max(100),
});
export type CustomerAppealLookupInput = z.infer<typeof customerAppealLookupInputSchema>;

export const customerAppealLookupResponseSchema = dataEnvelope(
  z.object({ result: z.enum(['ok', 'not_found', 'already_appealed']) }),
);

export const customerAppealProofInputSchema = z.object({
  fileName: z.string().trim().min(1).max(160),
  mimeType: proofMimeTypeSchema,
  sizeBytes: z.number().int().positive().max(2_000_000),
  contentBase64: z.string().min(1).max(2_700_000),
});

export const customerAppealInputSchema = z.object({
  accountId: z.string().trim().min(1).max(100),
  explanation: z.string().trim().min(1).max(4_000),
  contactEmail: z.email().max(254).optional(),
  proof: z.array(customerAppealProofInputSchema).max(3),
});
export type CustomerAppealInput = z.infer<typeof customerAppealInputSchema>;

export const customerAppealSummarySchema = z.object({
  id: objectIdSchema,
  accountId: z.string(),
  status: z.enum(['SENT', 'IN_REVIEW', 'UNBLOCKED', 'KEPT_BLOCKED']),
  sentAt: z.iso.datetime(),
  decisionReason: z.string().nullable(),
});
export type CustomerAppealSummary = z.infer<typeof customerAppealSummarySchema>;
export const customerAppealResponseSchema = dataEnvelope(customerAppealSummarySchema);
