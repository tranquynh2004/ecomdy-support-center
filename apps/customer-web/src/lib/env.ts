import { z } from 'zod';

const schema = z.object({
  // Absolute URL in production/local, or a relative path (/api/v1) when Vercel Preview proxies /api/*.
  NEXT_PUBLIC_API_BASE_URL: z
    .string()
    .refine(
      (value) => value.startsWith('/') || /^https?:\/\//.test(value),
      'must be an http(s) URL or start with /',
    )
    .default('/api/v1'),
  NEXT_PUBLIC_ASSISTANT_NAME: z.string().min(1).default('HiDY'),
});

// NEXT_PUBLIC_* values are inlined at build time, so each one must be referenced literally here.
export const env = schema.parse({
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL || undefined,
  NEXT_PUBLIC_ASSISTANT_NAME: process.env.NEXT_PUBLIC_ASSISTANT_NAME || undefined,
});
