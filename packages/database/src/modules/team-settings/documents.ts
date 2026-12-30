import { ObjectId } from 'mongodb';
import { z } from 'zod';

export const TEAM_SETTINGS = 'team_settings';

export const teamSettingsDocSchema = z.object({
  _id: z.instanceof(ObjectId),
  seedKey: z.string().min(1),
  side: z.enum(['ECOMDY', 'PARTNER']),
  partnerId: z.instanceof(ObjectId).nullable(),
  replyHours: z.object({
    urgent: z.number().int().min(1).max(80),
    normal: z.number().int().min(1).max(80),
    low: z.number().int().min(1).max(80),
  }),
  rules: z.object({
    pings: z.object({
      newRequest: z.boolean(),
      customerReplied: z.boolean(),
      sentBack: z.boolean(),
      escalatedIn: z.boolean(),
    }),
    pingWho: z.enum(['owner', 'team']),
    autoEscalate: z.boolean(),
    autoEscalateHours: z.number().int().min(1).max(80),
    whoCanEscalate: z.enum(['admins', 'everyone']),
  }),
  chatbot: z.object({
    greeting: z.string().min(1),
    tone: z.enum(['friendly', 'professional']),
    replyInCustomerLanguage: z.boolean(),
    questionLimit: z.number().int().min(3).max(30),
    handOverWhen: z.object({
      asksForPerson: z.boolean(),
      urgentRule: z.boolean(),
      seemsUpset: z.boolean(),
    }),
    outsideHoursMessage: z.string().min(1),
    onlyFromKnowledge: z.boolean(),
    alwaysHandOverTopics: z.array(z.string()),
    askRatingWhenSolved: z.boolean(),
    askEmail: z.enum(['handover', 'start']),
  }),
  version: z.number().int().positive(),
  updatedAt: z.date(),
});
export type TeamSettingsDoc = z.infer<typeof teamSettingsDocSchema>;
