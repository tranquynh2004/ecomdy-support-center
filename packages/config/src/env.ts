import { z } from 'zod';

export const appEnvSchema = z.enum(['local', 'test', 'staging', 'production']);
export type AppEnv = z.infer<typeof appEnvSchema>;

/** True for environments that serve real traffic. Stricter rules (replica set, cookie flags) apply there. */
export const isDeployedEnv = (appEnv: AppEnv): boolean =>
  appEnv === 'staging' || appEnv === 'production';

/** Validate environment variables once at startup. Throws one readable error listing every problem. */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined> = process.env,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}

const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);
const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

export const commonEnvShape = {
  APP_ENV: appEnvSchema.default('local'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
};

export const infraEnvShape = {
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  MONGODB_DB: z.string().min(1),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must start with redis:// or rediss://'),
};

export const cookieEnvShape = {
  COOKIE_PREFIX: z.preprocess(emptyToUndefined, z.string().optional()),
  COOKIE_SECURE: booleanString.default(false),
};

/** Staging and production must not weaken cookie flags (see API_CONTRACTS.md section 6.1). */
export function assertCookiePolicy(env: {
  APP_ENV: AppEnv;
  COOKIE_PREFIX?: string | undefined;
  COOKIE_SECURE: boolean;
}) {
  if (isDeployedEnv(env.APP_ENV)) {
    if (env.COOKIE_PREFIX !== '__Host-' || !env.COOKIE_SECURE) {
      throw new Error(
        'In staging/production COOKIE_PREFIX must be "__Host-" and COOKIE_SECURE must be "true".',
      );
    }
  }
}

export { booleanString, emptyToUndefined };
