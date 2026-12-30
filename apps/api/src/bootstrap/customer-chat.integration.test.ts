import 'reflect-metadata';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  customerChatDetailResponseSchema,
  customerChatMessageInputSchema,
} from '@ecomdy/contracts';
import { createCore } from '@ecomdy/core';
import {
  createMongo,
  migrations,
  runMigrations,
  type MessageDoc,
  type MongoConnection,
  MESSAGES,
} from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { ObjectId } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import { PublicChatModule } from '../public-chat/public-chat.module';
import { CORE } from './tokens';

const mongoUri = process.env.MONGODB_TEST_URI;
const redisUrl = process.env.REDIS_TEST_URL;

describe.skipIf(!mongoUri || !redisUrl)('public customer chat API', () => {
  let app: INestApplication;
  let mongo: MongoConnection;
  let redis: Redis;
  let base: string;

  beforeAll(async () => {
    mongo = await createMongo({
      uri: mongoUri!,
      dbName: `customer_chat_api_${process.pid}`,
      appName: 'customer-chat-test',
    });
    await runMigrations(mongo.db, migrations);
    redis = createRedis(redisUrl!, { connectionName: 'customer-chat-test' });
    const core = createCore({
      mongo: mongo.client,
      db: mongo.db,
      redis,
      keys: createKeys('local'),
      now: () => new Date(),
    });

    @Module({
      imports: [PublicChatModule],
      providers: [{ provide: CORE, useValue: core }],
    })
    class TestModule {}

    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1/public/chat`;
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.db.dropDatabase();
    await mongo?.close();
    await redis?.quit();
  });

  it('uses the guest cookie as the only conversation capability and omits internal notes', async () => {
    const startedResponse = await fetch(`${base}/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'I need help with an unlisted issue.' }),
    });
    expect(startedResponse.status).toBe(201);
    const cookieHeader = startedResponse.headers.get('set-cookie');
    expect(cookieHeader).toMatch(/^__Host-ecomdy_chat=[A-Za-z0-9_-]{43};/);
    const cookie = cookieHeader?.split(';')[0];
    expect(cookie).toBeTruthy();
    const startedBody: unknown = await startedResponse.json();
    const started = customerChatDetailResponseSchema.parse(startedBody).data;
    expect(JSON.stringify(startedBody)).not.toContain(cookie?.split('=')[1] ?? '');
    expect(started.status).toBe('WAITING_FOR_TEAM');

    const secretNote: MessageDoc = {
      _id: new ObjectId(),
      seedKey: `runtime:${new ObjectId().toHexString()}`,
      conversationId: new ObjectId(started.id),
      from: 'TEAM',
      text: 'private staff note must not leak',
      sentAt: new Date(),
      visibility: 'INTERNAL',
    };
    await mongo.db.collection<MessageDoc>(MESSAGES).insertOne(secretNote);

    const detailResponse = await fetch(`${base}/conversations/${started.id}`, {
      headers: { Cookie: cookie! },
    });
    const detail = customerChatDetailResponseSchema.parse(await detailResponse.json()).data;
    expect(detail.messages.some((message) => message.text.includes('private staff note'))).toBe(false);

    const unauthorized = await fetch(`${base}/conversations/${started.id}`, {
      headers: { Cookie: '__Host-ecomdy_chat=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    });
    expect(unauthorized.status).toBe(404);

    const message = customerChatMessageInputSchema.parse({ text: 'Another question.' });
    const reply = await fetch(`${base}/conversations/${started.id}/messages`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
    expect(customerChatDetailResponseSchema.parse(await reply.json()).data.messages.at(-2)?.from)
      .toBe('CUSTOMER');

    const resolved = await fetch(`${base}/conversations/${started.id}/resolution`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(customerChatDetailResponseSchema.parse(await resolved.json()).data.status).toBe('SOLVED');

    const rated = await fetch(`${base}/conversations/${started.id}/rating`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ stars: 5, comment: null, done: true }),
    });
    expect(customerChatDetailResponseSchema.parse(await rated.json()).data.rating).toMatchObject({
      stars: 5,
      done: true,
    });
  });
});
