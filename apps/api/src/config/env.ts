import {
  assertCookiePolicy,
  commonEnvShape,
  compileOriginAllowlist,
  cookieEnvShape,
  emptyToUndefined,
  infraEnvShape,
  booleanString,
  parseEnv,
  parseOriginList,
} from '@ecomdy/config';
import { z } from 'zod';

const portSchema = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(65535).optional(),
);

const schema = z.object({
  ...commonEnvShape,
  ...infraEnvShape,
  ...cookieEnvShape,
  // API_PORT wins; otherwise PORT (injected by hosts such as Railway); otherwise 4000.
  API_PORT: portSchema,
  PORT: portSchema,
  CORS_ORIGINS: z.string().min(1, 'set at least one allowed browser origin'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  LOCAL_EMAIL_OTP_AUTH_ENABLED: booleanString.default(false),
  LOCAL_STAFF_OTP: z.preprocess(emptyToUndefined, z.string().optional()),
  RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().optional()),
});

export type ApiEnv = z.infer<typeof schema> & {
  listenPort: number;
  corsAllowlist: ReturnType<typeof compileOriginAllowlist>;
};

export function assertLocalOtpAuthPolicy(
  env: Pick<ApiEnv, 'APP_ENV' | 'LOCAL_EMAIL_OTP_AUTH_ENABLED' | 'LOCAL_STAFF_OTP'>,
): void {
  if (!env.LOCAL_EMAIL_OTP_AUTH_ENABLED) return;
  if (env.APP_ENV !== 'local')
    throw new Error('LOCAL_EMAIL_OTP_AUTH_ENABLED may only be enabled when APP_ENV=local.');
  if (!/^\d{6}$/.test(env.LOCAL_STAFF_OTP ?? ''))
    throw new Error('LOCAL_STAFF_OTP must be a six-digit code when local OTP auth is enabled.');
}

export function assertEmailPolicy(env: Pick<ApiEnv, 'RESEND_API_KEY' | 'EMAIL_FROM'>): void {
  if (env.RESEND_API_KEY && !env.EMAIL_FROM)
    throw new Error('EMAIL_FROM is required when RESEND_API_KEY is set.');
}

let cached: ApiEnv | undefined;

/** Parsed once at startup. Any invalid value stops the process before it serves traffic. */
export function getEnv(): ApiEnv {
  if (cached) return cached;
  const parsed = parseEnv(schema);
  assertCookiePolicy(parsed);
  assertLocalOtpAuthPolicy(parsed);
  assertEmailPolicy(parsed);
  const corsAllowlist = compileOriginAllowlist(parseOriginList(parsed.CORS_ORIGINS), {
    allowWildcards: parsed.APP_ENV !== 'production',
  });
  cached = { ...parsed, listenPort: parsed.API_PORT ?? parsed.PORT ?? 4000, corsAllowlist };
  return cached;
}
