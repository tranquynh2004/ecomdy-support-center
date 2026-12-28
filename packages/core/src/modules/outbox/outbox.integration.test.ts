import { createMongo, migrations, runMigrations, type MongoConnection } from '@ecomdy/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../shared/transaction';
import { createWebhookService, type WebhookProvider } from '../webhooks';
import { createOutboxService, type OutboxEvent, type RelayOptions } from '.';

const uri = process.env.MONGODB_URI;

const options = (owner: string): RelayOptions => ({
  owner,
  batchSize: 100,
  leaseMs: 30_000,
  maxAttempts: 3,
  publishTimeoutMs: 1_000,
});

describe.skipIf(!uri)('outbox and webhooks (needs MONGODB_URI)', () => {
  let mongo: MongoConnection;
  let clock = new Date('2027-01-01T00:00:00Z').getTime();
  const now = () => new Date(clock);

  const setup = () => {
    const outbox = createOutboxService({ db: mongo.db, now });
    const webhooks = createWebhookService({ mongo: mongo.client, db: mongo.db, now, outbox });
    return { outbox, webhooks };
  };
  const events = () => mongo.db.collection<OutboxEvent>('outbox_events');
  const enqueue = async (count: number) => {
    const { outbox } = setup();
    await withTransaction(mongo.client, async (session) => {
      for (let index = 0; index < count; index += 1)
        await outbox.enqueue(session, { type: 'test', payload: { index } });
    });
  };

  beforeAll(async () => {
    mongo = await createMongo({ uri: uri!, dbName: `t_core_${Date.now()}`, appName: 'test' });
    await runMigrations(mongo.db, migrations);
  });
  beforeEach(async () => {
    await Promise.all([
      events().deleteMany({}),
      mongo.db.collection('webhook_events').deleteMany({}),
    ]);
  });
  afterAll(async () => {
    await mongo?.db.dropDatabase();
    await mongo?.close();
  });

  it('rolls the event back with the business write', async () => {
    const { outbox } = setup();
    await expect(
      withTransaction(mongo.client, async (session) => {
        await mongo.db.collection('business').insertOne({ a: 1 }, { session });
        await outbox.enqueue(session, { type: 'test', payload: {} });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await events().countDocuments()).toBe(0);
    expect(await mongo.db.collection('business').countDocuments()).toBe(0);
  });

  it('refuses to enqueue outside a transaction', async () => {
    const { outbox } = setup();
    await mongo.client.withSession(async (session) => {
      await expect(outbox.enqueue(session, { type: 'test', payload: {} })).rejects.toThrow(
        /transaction/,
      );
    });
  });

  it('never lets two parallel workers publish the same event', async () => {
    await enqueue(60);
    const seen: string[] = [];
    const publisher = {
      publish: async (event: OutboxEvent) => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        seen.push(event._id);
      },
    };
    const results = await Promise.all(
      ['a', 'b'].map((owner) => setup().outbox.relayOnce(publisher, options(owner))),
    );
    expect(seen).toHaveLength(60);
    expect(new Set(seen).size).toBe(60);
    expect(results.every((result) => result.published > 0)).toBe(true);
    expect(await events().countDocuments({ status: 'PUBLISHED' })).toBe(60);
  });

  it('reclaims an expired lease and ignores the stale owner', async () => {
    await enqueue(1);
    const { outbox } = setup();
    expect(await outbox.claim(options('crashed'))).not.toBeNull();
    expect(await outbox.claim(options('other'))).toBeNull();
    clock += 31_000;
    const result = await outbox.relayOnce({ publish: async () => undefined }, options('other'));
    expect(result.published).toBe(1);
    expect((await events().findOne())?.attempts).toBe(2);
  });

  it('backs off, then marks the event DEAD', async () => {
    await enqueue(1);
    const { outbox } = setup();
    const failing = {
      publish: async () => {
        throw new Error('down');
      },
    };
    expect((await outbox.relayOnce(failing, options('a'))).retried).toBe(1);
    expect((await outbox.relayOnce(failing, options('a'))).retried).toBe(0);
    clock += 10_000;
    await outbox.relayOnce(failing, options('a'));
    clock += 10_000;
    expect((await outbox.relayOnce(failing, options('a'))).dead).toBe(1);
    expect(await events().findOne()).toMatchObject({ status: 'DEAD', attempts: 3 });
  });

  it('marks a lease that expired on the last attempt as DEAD', async () => {
    await enqueue(1);
    const { outbox } = setup();
    for (let index = 0; index < 3; index += 1) {
      expect(await outbox.claim(options('crash'))).not.toBeNull();
      clock += 31_000;
    }
    const result = await outbox.relayOnce({ publish: async () => undefined }, options('a'));
    expect(result).toEqual({ published: 0, retried: 0, dead: 1 });
  });

  it('stores a webhook once, even when delivered concurrently', async () => {
    const { webhooks } = setup();
    const provider: WebhookProvider = {
      name: 'fake',
      verifier: { verify: () => true },
      parse: () => ({ eventId: 'evt-1', type: 't', payload: {} }),
    };
    const request = { rawBody: Buffer.from('{}'), headers: {} };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => webhooks.ingest(provider, request)),
    );
    expect(results.filter((result) => !result.duplicate)).toHaveLength(1);
    expect(await mongo.db.collection('webhook_events').countDocuments()).toBe(1);
    expect(await events().countDocuments()).toBe(1);
  });
});
