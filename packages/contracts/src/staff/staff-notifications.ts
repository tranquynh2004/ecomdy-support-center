import { z } from 'zod';
import { dataEnvelope } from '../common/envelope';

export const staffNotificationKindSchema = z.enum([
  'urgent',
  'assigned',
  'replied',
  'escalated',
  'sent_back',
  'appeal',
]);
export type StaffNotificationKind = z.infer<typeof staffNotificationKindSchema>;
export const staffNotificationSchema = z.object({
  key: z.string().min(1).max(240),
  kind: staffNotificationKindSchema,
  title: z.string().min(1).max(200),
  requestId: z.string().regex(/^[a-f0-9]{24}$/),
  requestTitle: z.string().max(200),
  at: z.iso.datetime(),
  isRead: z.boolean(),
});
export type StaffNotification = z.infer<typeof staffNotificationSchema>;
export const staffNotificationsResponseSchema = dataEnvelope(z.array(staffNotificationSchema));
export const staffNotificationReadInputSchema = z.object({
  keys: z.array(z.string().min(1).max(240)).min(1).max(100),
});
export const staffNotificationReadResponseSchema = dataEnvelope(
  z.object({ updated: z.number().int().nonnegative() }),
);
