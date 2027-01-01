import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { compileOriginAllowlist } from '@ecomdy/config';
import type { Core } from '@ecomdy/core';
import { createCore } from '@ecomdy/core';
import {
  errorBodySchema,
  requestEmailOtpResponseSchema,
  staffIdentityResponseSchema,
} from '@ecomdy/contracts';
import {
  createMongo,
  migrations,
  runMigrations,
  seedStaffUsers,
  type MongoConnection,
} from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthModule } from '../auth/auth.module';
import { readSessionToken, sessionCookieName } from '../auth/cookies';
import { configureApp } from './configure-app';
import { createSecurityStore } from './security-store';
import { CORE, SECURITY_STORE } from './tokens';
import { SecurityModule } from '../security/security';

const ORIGIN = 'http://localhost:3000';
const redisUrl = process.env.REDIS_URL;
const mongoUri = process.env.MONGODB_URI;
const TEST_OTP = '654321';
const envKeys = [
  'APP_ENV',
  'LOCAL_EMAIL_OTP_AUTH_ENABLED',
  'LOCAL_STAFF_OTP',
  'CORS_ORIGINS',
  'COOKIE_PREFIX',
  'COOKIE_SECURE',
  'TRUST_PROXY_HOPS',
  'API_PORT',
  'PORT',
  'LOG_LEVEL',
  'MONGODB_URI',
  'MONGODB_DB',
  'REDIS_URL',
] as const;
const savedEnv = new Map<string, string | undefined>();

let app: NestExpressApplication;
let base: string;
let redis: Redis;
let mongo: MongoConnection;
let nextClientIp = 1;
const keys = createKeys('test');

function clientIp(): string {
  const value = nextClientIp++;
  return `10.${Math.floor(value / 65_000) % 250}.${Math.floor(value / 254) % 250}.${(value % 254) + 1}`;
}

function requestHeaders(ip = clientIp()): Record<string, string> {
  return {
    Origin: ORIGIN,
    'X-Requested-With': 'ecomdy',
    'Content-Type': 'application/json',
    'X-Forwarded-For': ip,
  };
}

async function post(path: string, body: unknown, headers = requestHeaders()): Promise<Response> {
  return fetch(`${base}/api/v1${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe.skipIf(!redisUrl || !mongoUri)(
  'local staff email OTP auth (needs MongoDB and Redis)',
  () => {
    beforeAll(async () => {
      for (const key of envKeys) savedEnv.set(key, process.env[key]);
      process.env.APP_ENV = 'local';
      process.env.LOCAL_EMAIL_OTP_AUTH_ENABLED = 'true';
      process.env.LOCAL_STAFF_OTP = TEST_OTP;
      process.env.CORS_ORIGINS = ORIGIN;
      process.env.COOKIE_PREFIX = '';
      process.env.COOKIE_SECURE = 'false';
      process.env.TRUST_PROXY_HOPS = '1';
      process.env.API_PORT = '4000';
      process.env.PORT = '';
      process.env.LOG_LEVEL = 'silent';
      process.env.MONGODB_URI = mongoUri;
      process.env.MONGODB_DB = `t_auth_${Date.now()}`;
      process.env.REDIS_URL = redisUrl;

      redis = createRedis(redisUrl!, { connectionName: 'auth-test' });
      mongo = await createMongo({
        uri: mongoUri!,
        dbName: process.env.MONGODB_DB!,
        appName: 'auth-test',
      });
      await runMigrations(mongo.db, migrations);
      await seedStaffUsers(mongo.db);

      const core = createCore({
        mongo: mongo.client,
        db: mongo.db,
        redis,
        keys,
        now: () => new Date(),
      });

      @Global()
      @Module({
        providers: [
          { provide: CORE, useValue: core },
          { provide: SECURITY_STORE, useValue: createSecurityStore(redis, keys) },
        ],
        exports: [CORE, SECURITY_STORE],
      })
      class Globals {}

      const corsAllowlist = compileOriginAllowlist([ORIGIN], { allowWildcards: false });

      @Module({
        imports: [
          Globals,
          AuthModule,
          SecurityModule.forRoot({
            inject: [CORE],
            useFactory: (injectedCore: Core) => ({
              corsAllowlist,
              resolvePrincipal: async (request) => {
                const token = readSessionToken(
                  request.headers.cookie,
                  sessionCookieName({
                    COOKIE_PREFIX: process.env.COOKIE_PREFIX,
                  }),
                );
                return token ? injectedCore.identity.auth.resolveSession(token) : null;
              },
            }),
          }),
        ],
      })
      class TestModule {}

      app = await NestFactory.create<NestExpressApplication>(TestModule, {
        logger: false,
        rawBody: true,
      });
      configureApp(app, { TRUST_PROXY_HOPS: 1, corsAllowlist });
      await app.listen(0, '127.0.0.1');
      base = await app.getUrl();
    });

    afterAll(async () => {
      await app?.close();
      await redis?.quit();
      await mongo?.db.dropDatabase();
      await mongo?.close();
      for (const key of envKeys) {
        const value = savedEnv.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });

    it('returns the same generic verify error for an unknown email and a wrong code', async () => {
      const unknownResponse = await post('/auth/email-otp/challenges', {
        email: 'unknown@ecomdy.local',
      });
      const unknownChallenge = requestEmailOtpResponseSchema.parse(await unknownResponse.json());
      const unknownVerify = await post('/auth/email-otp/verify', {
        challengeId: unknownChallenge.data.challengeId,
        otp: TEST_OTP,
      });
      const knownChallengeResponse = await post('/auth/email-otp/challenges', {
        email: 'admin@ecomdy.local',
      });
      const knownChallenge = requestEmailOtpResponseSchema.parse(
        await knownChallengeResponse.json(),
      );
      const wrongCode = await post('/auth/email-otp/verify', {
        challengeId: knownChallenge.data.challengeId,
        otp: '111111',
      });

      expect(unknownResponse.status).toBe(200);
      expect(knownChallengeResponse.status).toBe(200);
      expect(unknownVerify.status).toBe(401);
      expect(wrongCode.status).toBe(401);
      expect(errorBodySchema.parse(await unknownVerify.json()).error.message).toBe(
        errorBodySchema.parse(await wrongCode.json()).error.message,
      );
    });

    it('locks a challenge after five wrong codes and does not allow it to be reused', async () => {
      const response = await post('/auth/email-otp/challenges', { email: 'agent@ecomdy.local' });
      const challenge = requestEmailOtpResponseSchema.parse(await response.json());

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          (
            await post('/auth/email-otp/verify', {
              challengeId: challenge.data.challengeId,
              otp: '111111',
            })
          ).status,
        ).toBe(401);
      }
      expect(
        (
          await post('/auth/email-otp/verify', {
            challengeId: challenge.data.challengeId,
            otp: TEST_OTP,
          })
        ).status,
      ).toBe(410);
    });

    it('expires challenges after five minutes', async () => {
      const response = await post('/auth/email-otp/challenges', { email: 'admin@ecomdy.local' });
      const challenge = requestEmailOtpResponseSchema.parse(await response.json());
      const hash = createHash('sha256')
        .update(`email-otp:${challenge.data.challengeId}`)
        .digest('hex');
      await redis.expire(keys.session(hash), 1);
      await new Promise((resolve) => setTimeout(resolve, 1_100));

      const expired = await post('/auth/email-otp/verify', {
        challengeId: challenge.data.challengeId,
        otp: TEST_OTP,
      });
      expect(expired.status).toBe(410);
    });

    it('creates an audited session once, returns /me, and logs out', async () => {
      const requestResponse = await post('/auth/email-otp/challenges', {
        email: 'admin@ecomdy.local',
      });
      const challenge = requestEmailOtpResponseSchema.parse(await requestResponse.json());
      const verify = await post('/auth/email-otp/verify', {
        challengeId: challenge.data.challengeId,
        otp: TEST_OTP,
      });
      const identity = staffIdentityResponseSchema.parse(await verify.json());
      const setCookie = verify.headers.get('set-cookie');

      expect(verify.status).toBe(200);
      expect(identity.data.email).toBe('admin@ecomdy.local');
      expect(setCookie).toContain(`${sessionCookieName({ COOKIE_PREFIX: '' })}=`);
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).not.toContain('Domain=');

      if (!setCookie) throw new Error('Expected the login response to set a session cookie.');
      const cookie = setCookie.split(';')[0];
      if (!cookie) throw new Error('Expected the session cookie pair.');
      const me = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Cookie: cookie, 'X-Forwarded-For': clientIp() },
      });
      expect(staffIdentityResponseSchema.parse(await me.json()).data.role).toBe('ADMIN');

      const challengeReuse = await post('/auth/email-otp/verify', {
        challengeId: challenge.data.challengeId,
        otp: TEST_OTP,
      });
      expect(challengeReuse.status).toBe(410);

      const logout = await post('/auth/logout', {}, { ...requestHeaders(), Cookie: cookie });
      expect(logout.status).toBe(204);
      expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
      const afterLogout = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Cookie: cookie, 'X-Forwarded-For': clientIp() },
      });
      expect(afterLogout.status).toBe(401);
      expect(await mongo.db.collection('audit_logs').countDocuments({ action: 'auth.login' })).toBe(
        1,
      );
      expect(
        await mongo.db.collection('audit_logs').countDocuments({ action: 'auth.logout' }),
      ).toBe(1);
    });

    it('requires the allowlisted Origin and applies rate limits to OTP requests', async () => {
      const rejected = await post(
        '/auth/email-otp/challenges',
        { email: 'admin@ecomdy.local' },
        {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ecomdy',
          'X-Forwarded-For': clientIp(),
        },
      );
      expect(rejected.status).toBe(403);

      const ip = clientIp();
      const results: number[] = [];
      for (let attempt = 0; attempt < 11; attempt += 1) {
        const response = await post(
          '/auth/email-otp/challenges',
          { email: 'admin@ecomdy.local' },
          requestHeaders(ip),
        );
        results.push(response.status);
      }
      expect(results.slice(0, 10).every((status) => status === 200)).toBe(true);
      expect(results[10]).toBe(429);

      const challengeResponse = await post('/auth/email-otp/challenges', {
        email: 'admin@ecomdy.local',
      });
      const challenge = requestEmailOtpResponseSchema.parse(await challengeResponse.json());
      const verifyIp = clientIp();
      const verifyStatuses: number[] = [];
      for (let attempt = 0; attempt < 11; attempt += 1) {
        const response = await post(
          '/auth/email-otp/verify',
          { challengeId: challenge.data.challengeId, otp: '111111' },
          requestHeaders(verifyIp),
        );
        verifyStatuses.push(response.status);
      }
      expect(verifyStatuses[10]).toBe(429);
    });

    it('issues a random single-use code with a resend cooldown when email delivery is used', async () => {
      const auth = createCore({
        mongo: mongo.client,
        db: mongo.db,
        redis,
        keys,
        now: () => new Date(),
      }).identity.auth;
      const known = await auth.requestOtp('agent@ecomdy.local');
      expect(known.code).toMatch(/^\d{6}$/);
      await expect(auth.requestOtp('agent@ecomdy.local')).rejects.toMatchObject({
        code: 'RATE_LIMITED',
      });
      expect((await auth.requestOtp('nobody@ecomdy.local')).code).toBeNull();
      const session = await auth.verifyOtp(known.challengeId, known.code!);
      expect(session.user.email).toBe('agent@ecomdy.local');
      await expect(auth.verifyOtp(known.challengeId, known.code!)).rejects.toMatchObject({
        code: 'CHALLENGE_EXPIRED',
      });
    });
  },
);
