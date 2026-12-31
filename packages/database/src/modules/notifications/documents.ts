import { z } from 'zod';
import { ObjectId } from 'mongodb';

export const NOTIFICATION_READS = 'notification_reads';

export const notificationReadDocSchema = z.object({
  _id: z.instanceof(ObjectId),
  agentId: z.instanceof(ObjectId),
  notificationKey: z.string().min(1).max(240),
  partnerId: z.instanceof(ObjectId).nullable(),
  readAt: z.date(),
});
export type NotificationReadDoc = z.infer<typeof notificationReadDocSchema>;
