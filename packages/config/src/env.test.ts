import { describe, expect, it } from 'vitest';
import { assertCookiePolicy, isDeployedEnv, parseEnv } from './env';
import { z } from 'zod';

describe('isDeployedEnv', () => {
  it('is true only for staging and production', () => {
    expect(
      ['local', 'test', 'staging', 'production'].map((e) => isDeployedEnv(e as never)),
    ).toEqual([false, false, true, true]);
  });
});

describe('assertCookiePolicy', () => {
  it('accepts weak cookies locally but not in staging/production', () => {
    expect(() =>
      assertCookiePolicy({ APP_ENV: 'local', COOKIE_PREFIX: undefined, COOKIE_SECURE: false }),
    ).not.toThrow();
    expect(() =>
      assertCookiePolicy({ APP_ENV: 'staging', COOKIE_PREFIX: undefined, COOKIE_SECURE: false }),
    ).toThrow();
    expect(() =>
      assertCookiePolicy({ APP_ENV: 'production', COOKIE_PREFIX: '__Host-', COOKIE_SECURE: false }),
    ).toThrow();
    expect(() =>
      assertCookiePolicy({ APP_ENV: 'production', COOKIE_PREFIX: '__Host-', COOKIE_SECURE: true }),
    ).not.toThrow();
  });
});

describe('parseEnv', () => {
  it('lists every problem in one error', () => {
    const schema = z.object({ A: z.string().min(1), B: z.coerce.number().int() });
    expect(() => parseEnv(schema, { A: '', B: 'x' })).toThrow(/A:[\s\S]*B:/);
  });
});
