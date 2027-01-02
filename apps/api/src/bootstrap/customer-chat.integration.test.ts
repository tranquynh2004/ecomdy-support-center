import 'reflect-metadata';
import { Module, type INestApplication, Global } from '@nestjs/common';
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
  CONVERSATIONS,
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

    @Global()
    @Module({ providers: [{ provide: CORE, useValue: core }], exports: [CORE] })
    class TestCoreModule {}

    @Module({ imports: [TestCoreModule, PublicChatModule] })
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
    expect(started.status).toBe('OPEN');
    expect(started.waitingForTeam).toBe(true);
    const followUp = await fetch(`${base}/conversations/${started.id}/messages`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'One more detail.' }),
    });
    const followed = customerChatDetailResponseSchema.parse(await followUp.json()).data;
    expect(followed.messages.at(-1)?.from).toBe('BOT');
    expect(followed.messages.at(-1)?.text).not.toBe(started.messages.at(-1)?.text);
    expect(followed.waitingForTeam).toBe(true);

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
    expect(detail.messages.some((message) => message.text.includes('private staff note'))).toBe(
      false,
    );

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
    expect(
      customerChatDetailResponseSchema.parse(await reply.json()).data.messages.at(-2)?.from,
    ).toBe('CUSTOMER');

    const resolved = await fetch(`${base}/conversations/${started.id}/resolution`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(customerChatDetailResponseSchema.parse(await resolved.json()).data.status).toBe(
      'SOLVED',
    );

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

  it('records only one handoff when the action is submitted twice', async () => {
    const startedResponse = await fetch(`${base}/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Please help with an unlisted issue.' }),
    });
    const started = customerChatDetailResponseSchema.parse(await startedResponse.json()).data;
    const cookie = startedResponse.headers.get('set-cookie')?.split(';')[0];
    expect(cookie).toBeTruthy();

    const conversationId = new ObjectId(started.id);
    await mongo.db
      .collection(CONVERSATIONS)
      .updateOne({ _id: conversationId }, { $set: { status: 'BOT_ANSWERING' } });
    const messageCount = await mongo.db
      .collection<MessageDoc>(MESSAGES)
      .countDocuments({ conversationId });
    const auditLogs = mongo.db.collection('audit_logs');
    const outboxEvents = mongo.db.collection('outbox_events');
    const auditCount = await auditLogs.countDocuments({});
    const outboxCount = await outboxEvents.countDocuments({});

    const handoff = () =>
      fetch(`${base}/conversations/${started.id}/handoff`, {
        method: 'POST',
        headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
        body: '{}',
      });
    const first = await handoff();
    const second = await handoff();

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(customerChatDetailResponseSchema.parse(await first.json()).data.status).toBe('OPEN');
    expect(customerChatDetailResponseSchema.parse(await second.json()).data.status).toBe('OPEN');
    expect(await mongo.db.collection<MessageDoc>(MESSAGES).countDocuments({ conversationId })).toBe(
      messageCount + 1,
    );
    expect(await auditLogs.countDocuments({})).toBe(auditCount + 1);
    expect(await outboxEvents.countDocuments({})).toBe(outboxCount + 1);
  });

  it('records one customer resolution and reopens when the customer messages again', async () => {
    const startedResponse = await fetch(`${base}/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Please help with an issue.' }),
    });
    const started = customerChatDetailResponseSchema.parse(await startedResponse.json()).data;
    const cookie = startedResponse.headers.get('set-cookie')?.split(';')[0];
    expect(cookie).toBeTruthy();

    const conversationId = new ObjectId(started.id);
    await mongo.db
      .collection(CONVERSATIONS)
      .updateOne({ _id: conversationId }, { $set: { status: 'BOT_ANSWERING' } });
    const messages = mongo.db.collection<MessageDoc>(MESSAGES);
    const messageCount = await messages.countDocuments({ conversationId });
    const auditLogs = mongo.db.collection('audit_logs');
    const outboxEvents = mongo.db.collection('outbox_events');
    const resolve = () =>
      fetch(`${base}/conversations/${started.id}/resolution`, {
        method: 'POST',
        headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
        body: '{}',
      });

    const firstResolution = await resolve();
    const secondResolution = await resolve();
    expect(firstResolution.status).toBe(201);
    expect(secondResolution.status).toBe(201);
    expect(customerChatDetailResponseSchema.parse(await firstResolution.json()).data.status).toBe(
      'SOLVED',
    );
    expect(customerChatDetailResponseSchema.parse(await secondResolution.json()).data.status).toBe(
      'SOLVED',
    );
    expect(
      await auditLogs.countDocuments({
        action: 'conversation.customer_resolved',
        'entity.id': started.id,
      }),
    ).toBe(1);
    expect(
      await outboxEvents.countDocuments({
        type: 'conversation.customer_resolved',
        'payload.conversationId': started.id,
      }),
    ).toBe(1);

    const solved = await mongo.db.collection(CONVERSATIONS).findOne({ _id: conversationId });
    expect(solved?.customerResolvedAt).toBeInstanceOf(Date);
    expect(solved?.status).toBe('SOLVED');

    const followUp = await fetch(`${base}/conversations/${started.id}/messages`, {
      method: 'POST',
      headers: { Cookie: cookie!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'I have another question.' }),
    });
    expect(followUp.status).toBe(201);
    const reopened = customerChatDetailResponseSchema.parse(await followUp.json()).data;
    expect(reopened.status).toBe('OPEN');
    expect(reopened.messages.at(-1)?.from).toBe('CUSTOMER');
    const reopenedDoc = await mongo.db.collection(CONVERSATIONS).findOne({ _id: conversationId });
    expect(reopenedDoc?.status).toBe('WAITING_FOR_TEAM');
    expect(reopenedDoc?.customerResolvedAt).toEqual(solved?.customerResolvedAt);
    expect(await messages.countDocuments({ conversationId })).toBe(messageCount + 1);
    expect(
      await auditLogs.countDocuments({
        action: 'conversation.customer_reopened',
        'entity.id': started.id,
      }),
    ).toBe(1);
    expect(
      await outboxEvents.countDocuments({
        type: 'conversation.customer_reopened',
        'payload.conversationId': started.id,
      }),
    ).toBe(1);
  });
});
