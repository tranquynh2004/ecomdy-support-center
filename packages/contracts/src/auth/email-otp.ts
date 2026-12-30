import { z } from 'zod';
import { dataEnvelope } from '../common/envelope';
import { agentRoleSchema, agentSideSchema } from '../enums';

export const staffEmailSchema = z.string().trim().toLowerCase().pipe(z.email());
export const localOtpSchema = z.string().regex(/^\d{6}$/);
export const otpChallengeIdSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const requestEmailOtpSchema = z.object({ email: staffEmailSchema });
export type RequestEmailOtp = z.infer<typeof requestEmailOtpSchema>;

export const verifyEmailOtpSchema = z.object({
  challengeId: otpChallengeIdSchema,
  otp: localOtpSchema,
});
export type VerifyEmailOtp = z.infer<typeof verifyEmailOtpSchema>;

export const staffIdentitySchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  email: staffEmailSchema,
  displayName: z.string().min(1),
  role: agentRoleSchema,
  side: agentSideSchema,
  partnerId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .nullable(),
});
export type StaffIdentity = z.infer<typeof staffIdentitySchema>;

export const requestEmailOtpResponseSchema = dataEnvelope(
  z.object({ challengeId: otpChallengeIdSchema }),
);
export const staffIdentityResponseSchema = dataEnvelope(staffIdentitySchema);
