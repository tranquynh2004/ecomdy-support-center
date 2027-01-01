import type { ApiEnv } from '../config/env';

export async function sendOtpEmail(
  env: Pick<ApiEnv, 'RESEND_API_KEY' | 'EMAIL_FROM'>,
  to: string,
  code: string,
): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      subject: 'Your Ecomdy Support Center sign-in code',
      text: `Your sign-in code is ${code}. It expires in 5 minutes.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Email provider returned ${response.status}.`);
}
