import 'reflect-metadata';
import { Body, Controller, Get, Global, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { compileOriginAllowlist } from '@ecomdy/config';
import { createCore } from '@ecomdy/core';
import { createMongo, migrations, runMigrations, type MongoConnection } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  PublicRoute,
  RateLimit,
  RequireIdempotencyKey,
  SecurityModule,
  StaffRoute,
  ZodValidationPipe,
} from '../security/security';
import { LARK_PROVIDER, unconfiguredLarkProvider, WebhooksController } from '../webhooks/webhooks';
import { configureApp } from './configure-app';
import { createSecurityStore } from './security-store';
import { CORE, SECURITY_STORE } from './tokens';

const ORIGIN = 'https://web.example.com';
const redisUrl = process.env.REDIS_URL;
const mongoUri = process.env.MONGODB_URI;

let executions = 0;

@Controller('t')
class ProbeController {
  @Get('undeclared')
  undeclared() {
    return { data: 'leak' };
  }

  @PublicRoute()
  @Post('echo')
  echo(@Body(new ZodValidationPipe(z.object({ name: z.string() }))) body: { name: string }) {
    executions += 1;
    return { data: { ...body, executions } };
  }

  @PublicRoute()
  @RequireIdempotencyKey()
  @Post('keyed')
  keyed() {
    return { data: true };
  }

  @PublicRoute()
  @RateLimit({ limit: 2, windowSeconds: 60 })
  @Get('limited')
  limited() {
    return { data: true };
  }

  @StaffRoute()
  @Get('staff')
  staff() {
    return { data: true };
  }
}

const headers = {
  Origin: ORIGIN,
  'X-Requested-With': 'ecomdy',
  'Content-Type': 'application/json',
};

async function boot(
  providers: { redis: Redis; mongo?: MongoConnection; provider?: unknown },
  trustHops = 1,
) {
  const keys = createKeys('test');
  const core = providers.mongo
    ? createCore({
        mongo: providers.mongo.client,
        db: providers.mongo.db,
        redis: providers.redis,
        keys,
        now: () => new Date(),
      })
    : {};
  const globals = [
    { provide: SECURITY_STORE, useValue: createSecurityStore(providers.redis, keys) },
    { provide: CORE, useValue: core },
  ];

  @Global()
  @Module({ providers: globals, exports: [SECURITY_STORE, CORE] })
  class Globals {}

  const corsAllowlist = compileOriginAllowlist([ORIGIN], { allowWildcards: false });

  @Module({
    imports: [
      Globals,
      SecurityModule.forRoot({ inject: [], useFactory: () => ({ corsAllowlist }) }),
    ],
    controllers: [ProbeController, WebhooksController],
    providers: [
      { provide: LARK_PROVIDER, useValue: providers.provider ?? unconfiguredLarkProvider },
    ],
  })
  class TestModule {}

  const app = await NestFactory.create<NestExpressApplication>(TestModule, {
    logger: false,
    rawBody: true,
  });
  configureApp(app, { TRUST_PROXY_HOPS: trustHops, corsAllowlist });
  await app.listen(0, '127.0.0.1');
  return { app, base: await app.getUrl() };
}

const codeOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

describe('default-deny, CSRF and validation', () => {
  let app: NestExpressApplication;
  let base: string;
  const redis = { eval: async () => [1, 60] } as unknown as Redis;

  beforeAll(async () => {
    ({ app, base } = await boot({ redis }));
  });
  afterAll(async () => {
    await app?.close();
  });

  const post = (override: Record<string, string | undefined>, body = '{"name":"a"}') => {
    const merged = Object.fromEntries(
      Object.entries({ ...headers, ...override }).filter(([, value]) => value !== undefined),
    ) as Record<string, string>;
    return fetch(`${base}/api/v1/t/echo`, { method: 'POST', headers: merged, body });
  };

  it('blocks a route without a route group', async () => {
    const response = await fetch(`${base}/api/v1/t/undeclared`);
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
  });

  it('requires sign-in on staff routes', async () => {
    expect((await fetch(`${base}/api/v1/t/staff`)).status).toBe(401);
  });

  it.each([
    ['missing Origin', { Origin: undefined }],
    ['foreign Origin', { Origin: 'https://evil.example' }],
    ['missing X-Requested-With', { 'X-Requested-With': undefined }],
    ['wrong Content-Type', { 'Content-Type': 'text/plain' }],
  ])('rejects a mutation with %s', async (_name, override) => {
    const response = await post(override);
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('CSRF_REJECTED');
  });

  it('accepts a valid mutation and reports validation details', async () => {
    expect((await post({})).status).toBe(201);
    const invalid = await post({}, '{"name":1}');
    expect(invalid.status).toBe(422);
    const body = (await invalid.json()) as { error: { details: { path: string[] }[] } };
    expect(body.error.details[0]?.path).toEqual(['name']);
  });

  it('maps malformed and oversized bodies to client errors', async () => {
    expect((await post({}, '{')).status).toBe(400);
    expect((await post({}, JSON.stringify({ name: 'x'.repeat(200_000) }))).status).toBe(413);
  });
});

describe.skipIf(!redisUrl)('rate limit and idempotency (needs REDIS_URL)', () => {
  let app: NestExpressApplication;
  let base: string;
  let redis: Redis;
  const run = `${Date.now()}`;
  const ip = (n: number) => ({ 'X-Forwarded-For': `10.${Number(run.slice(-2))}.0.${n}` });

  beforeAll(async () => {
    redis = createRedis(redisUrl!, { connectionName: 'test' });
    ({ app, base } = await boot({ redis }));
  });
  afterAll(async () => {
    await app?.close();
    await redis?.quit();
  });

  it('limits per client IP behind one trusted proxy', async () => {
    const hit = (n: number) => fetch(`${base}/api/v1/t/limited`, { headers: ip(n) });
    expect((await hit(1)).status).toBe(200);
    expect((await hit(1)).status).toBe(200);
    const limited = await hit(1);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await hit(2)).status).toBe(200);
  });

  it('replays the first response and rejects a reused key', async () => {
    const send = (name: string) =>
      fetch(`${base}/api/v1/t/echo`, {
        method: 'POST',
        headers: { ...headers, ...ip(3), 'Idempotency-Key': `key-${run}` },
        body: JSON.stringify({ name }),
      });
    const before = executions;
    const first = await send('a');
    const second = await send('a');
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.headers.get('idempotent-replayed')).toBe('true');
    expect(await second.json()).toEqual(await first.json());
    expect(executions).toBe(before + 1);
    expect(await codeOf(await send('b'))).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('frees the key when the request fails', async () => {
    const send = (body: unknown) =>
      fetch(`${base}/api/v1/t/echo`, {
        method: 'POST',
        headers: { ...headers, ...ip(4), 'Idempotency-Key': `fail-${run}` },
        body: JSON.stringify(body),
      });
    expect((await send({ name: 1 })).status).toBe(422);
    expect((await send({ name: 'fixed' })).status).toBe(201);
  });

  it('requires the header where declared', async () => {
    const response = await fetch(`${base}/api/v1/t/keyed`, {
      method: 'POST',
      headers: { ...headers, ...ip(5) },
      body: '{}',
    });
    expect(response.status).toBe(422);
  });
});

describe.skipIf(!redisUrl || !mongoUri)('POST /webhooks/lark (needs MongoDB and Redis)', () => {
  let app: NestExpressApplication;
  let base: string;
  let redis: Redis;
  let mongo: MongoConnection;
  const provider = {
    name: 'lark',
    verifier: {
      verify: ({ headers: h }: { headers: Record<string, unknown> }) =>
        h['x-test-signature'] === 'ok',
    },
    parse: (raw: Buffer) => ({
      eventId: (JSON.parse(raw.toString('utf8')) as { id: string }).id,
      type: 'test',
      payload: {},
    }),
  };

  beforeAll(async () => {
    redis = createRedis(redisUrl!, { connectionName: 'test' });
    mongo = await createMongo({ uri: mongoUri!, dbName: `t_api_${Date.now()}`, appName: 'test' });
    await runMigrations(mongo.db, migrations);
    ({ app, base } = await boot({ redis, mongo, provider }));
  });
  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await mongo?.db.dropDatabase();
    await mongo?.close();
  });

  const send = (signature: string) =>
    fetch(`${base}/webhooks/lark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Test-Signature': signature },
      body: '{"id":"evt-1"}',
    });

  it('rejects a bad signature and stores nothing', async () => {
    expect((await send('bad')).status).toBe(401);
    expect(await mongo.db.collection('webhook_events').countDocuments()).toBe(0);
  });

  it('answers 200 to a duplicate without processing it again', async () => {
    const first = await send('ok');
    const second = await send('ok');
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await second.json()).toEqual({ data: { received: true, duplicate: true } });
    expect(await mongo.db.collection('outbox_events').countDocuments()).toBe(1);
  });
});
