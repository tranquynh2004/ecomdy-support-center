import { z } from 'zod';

/** Ops routes (/health, /ready) are not wrapped in the data envelope. */
export const healthResponseSchema = z.object({ status: z.literal('ok') });
export const readyResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  checks: z.object({ mongo: z.boolean(), redis: z.boolean() }),
});
export type ReadyResponse = z.infer<typeof readyResponseSchema>;
