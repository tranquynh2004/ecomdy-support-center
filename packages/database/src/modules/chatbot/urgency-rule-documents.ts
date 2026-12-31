import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const URGENCY_RULES = 'urgency_rules';

export const urgencyRuleDocSchema = z.object({
  _id: z.instanceof(ObjectId),
  seedKey: z.string().min(1).nullable(),
  partnerId: z.instanceof(ObjectId).nullable(),
  category: z.enum(['payment', 'balance', 'accounts', 'ads', 'other']),
  text: z.string().min(1),
  urgency: z.enum(['urgent', 'normal', 'low']),
  examples: z.array(z.string()),
  updatedAt: z.date(),
});
export type UrgencyRuleDoc = z.infer<typeof urgencyRuleDocSchema>;
