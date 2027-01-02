import 'reflect-metadata';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  helpArticleFeedbackResponseSchema,
  helpArticleResponseSchema,
  helpArticlesResponseSchema,
  helpCategoriesResponseSchema,
} from '@ecomdy/contracts';
import { createCore } from '@ecomdy/core';
import {
  createMongo,
  HELP_ARTICLE_FEEDBACK,
  migrations,
  runMigrations,
  seedHelpCenter,
  type MongoConnection,
} from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import { HELP_OPTIONS, HelpController, HelpRateLimitGuard } from '../help/help.module';
import { CORE, REDIS } from './tokens';

const mongoUri = process.env.MONGODB_TEST_URI;
const redisUrl = process.env.REDIS_TEST_URL;

describe.skipIf(!mongoUri || !redisUrl)('public help API', () => {
  let app: INestApplication;
  let mongo: MongoConnection;
  let redis: Redis;
  let base: string;
  const prefix = `test:help:${process.pid}:${Date.now()}`;

  beforeAll(async () => {
    mongo = await createMongo({
      uri: mongoUri!,
      dbName: `help_api_${process.pid}`,
      appName: 'help-test',
    });
    await runMigrations(mongo.db, migrations);
    await seedHelpCenter(mongo.db);
    redis = createRedis(redisUrl!, { connectionName: 'help-test' });
    const core = createCore({
      mongo: mongo.client,
      db: mongo.db,
      redis,
      keys: createKeys('local'),
      now: () => new Date(),
    });

    @Module({
      controllers: [HelpController],
      providers: [
        HelpRateLimitGuard,
        { provide: CORE, useValue: core },
        { provide: REDIS, useValue: redis },
        {
          provide: HELP_OPTIONS,
          useValue: { keyPrefix: prefix, windowSeconds: 60, readLimit: 100, searchLimit: 2 },
        },
      ],
    })
    class TestModule {}

    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1/public/help`;
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.db.dropDatabase();
    await mongo?.close();
    await redis?.quit();
  });

  it('serves categories, articles and detail with cache headers', async () => {
    const categories = await fetch(`${base}/categories`);
    expect(categories.headers.get('cache-control')).toContain('max-age=60');
    expect(helpCategoriesResponseSchema.parse(await categories.json()).data).toHaveLength(5);

    const list = await fetch(`${base}/articles?limit=5`);
    expect(helpArticlesResponseSchema.parse(await list.json()).meta.hasMore).toBe(true);

    const detail = await fetch(`${base}/articles/download-an-invoice`);
    expect(helpArticleResponseSchema.parse(await detail.json()).data.related).toHaveLength(2);
  });

  it('returns the error envelope without cache headers', async () => {
    const missing = await fetch(`${base}/articles/missing`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBeNull();
    expect((await missing.json()).error.code).toBe('NOT_FOUND');
    expect((await fetch(`${base}/articles?limit=1000`)).status).toBe(422);
  });

  it('drops weak body-only matches and returns topic and reading time', async () => {
    const { helpCenter } = createCore({
      mongo: mongo.client,
      db: mongo.db,
      redis,
      keys: createKeys('local'),
      now: () => new Date(),
    });
    const found = await helpCenter.search({ q: 'suspended', limit: 10 });
    expect(found.data.map((article) => article.slug)).toHaveLength(2);
    expect(found.data.some((article) => /top.?up/i.test(article.title))).toBe(false);
    const popular = await helpCenter.listArticles({ sort: 'popular', limit: 6 });
    expect(popular.data[0]?.readMinutes).toBeGreaterThan(0);
    expect(popular.data[0]?.category.name).toBeTruthy();
  });

  it('rate limits search', async () => {
    expect((await fetch(`${base}/search?q=invoice`)).status).toBe(200);
    expect((await fetch(`${base}/search?q=a`)).status).toBe(422);
    const limited = await fetch(`${base}/search?q=invoice`);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('stores article feedback against a private guest cookie', async () => {
    const first = await fetch(`${base}/articles/download-an-invoice/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ helpful: true }),
    });
    expect(first.status).toBe(201);
    const cookieHeader = first.headers.get('set-cookie');
    expect(cookieHeader).toMatch(/^__Host-ecomdy_chat=[A-Za-z0-9_-]{43};/);
    const cookie = cookieHeader?.split(';')[0];

    const changed = await fetch(`${base}/articles/download-an-invoice/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
      body: JSON.stringify({ helpful: false }),
    });
    expect(helpArticleFeedbackResponseSchema.parse(await changed.json()).data.helpful).toBe(false);
    expect(
      await mongo.db
        .collection(HELP_ARTICLE_FEEDBACK)
        .countDocuments({ articleId: 'download-an-invoice' }),
    ).toBe(1);
  });
});
