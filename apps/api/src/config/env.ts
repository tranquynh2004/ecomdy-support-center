import {
  assertCookiePolicy,
  commonEnvShape,
  compileOriginAllowlist,
  cookieEnvShape,
  infraEnvShape,
  parseEnv,
  parseOriginList,
} from '@ecomdy/config';
import { z } from 'zod';

const schema = z.object({
  ...commonEnvShape,
  ...infraEnvShape,
  ...cookieEnvShape,
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().min(1, 'set at least one allowed browser origin'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

export type ApiEnv = z.infer<typeof schema> & {
  corsAllowlist: ReturnType<typeof compileOriginAllowlist>;
};

let cached: ApiEnv | undefined;

/** Parsed once at startup. Any invalid value stops the process before it serves traffic. */
export function getEnv(): ApiEnv {
  if (cached) return cached;
  const parsed = parseEnv(schema);
  assertCookiePolicy(parsed);
  const corsAllowlist = compileOriginAllowlist(parseOriginList(parsed.CORS_ORIGINS), {
    allowWildcards: parsed.APP_ENV !== 'production',
  });
  cached = { ...parsed, corsAllowlist };
  return cached;
}
