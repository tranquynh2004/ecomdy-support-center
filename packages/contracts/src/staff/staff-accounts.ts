import { z } from 'zod';
import { staffEmailSchema } from '../auth/email-otp';
import { agentRoleSchema, agentSideSchema } from '../enums';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const name = z.string().trim().min(1).max(80);

export const staffAccountSchema = z.object({
  id,
  email: z.string(),
  displayName: z.string(),
  role: agentRoleSchema,
  side: agentSideSchema,
  partnerId: id.nullable(),
  isTeamLeader: z.boolean(),
  status: z.enum(['ACTIVE', 'INVITED', 'LOCKED']),
  lastSignInAt: z.iso.datetime().nullable(),
});
export type StaffAccount = z.infer<typeof staffAccountSchema>;

export const staffAccountEventSchema = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  action: z.enum([
    'CREATED',
    'RENAMED',
    'TURNED_OFF',
    'TURNED_ON',
    'REMOVED',
    'MADE_LEADER',
    'UPDATED',
  ]),
  actorName: z.string(),
  actorSide: agentSideSchema,
  targetName: z.string(),
  company: z.string(),
});
export type StaffAccountEvent = z.infer<typeof staffAccountEventSchema>;

export const staffAccountsResponseSchema = z.object({
  data: z.object({
    accounts: z.array(staffAccountSchema),
    partners: z.array(z.object({ id, name: z.string() })),
    history: z.array(staffAccountEventSchema),
    viewer: z.object({ id, side: agentSideSchema, canManage: z.boolean() }),
  }),
});
export type StaffAccounts = z.infer<typeof staffAccountsResponseSchema>['data'];

export const staffAccountResponseSchema = z.object({ data: staffAccountSchema });

export const staffAccountInputSchema = z
  .object({
    email: staffEmailSchema,
    displayName: name,
    side: agentSideSchema,
    role: agentRoleSchema,
    partnerName: name.optional(),
  })
  .strict();
export type StaffAccountInput = z.infer<typeof staffAccountInputSchema>;

export const staffAccountPatchSchema = z.object({
  displayName: name.optional(),
  role: agentRoleSchema.optional(),
  isTeamLeader: z.boolean().optional(),
  locked: z.boolean().optional(),
  removed: z.literal(true).optional(),
});
export type StaffAccountPatch = z.infer<typeof staffAccountPatchSchema>;
