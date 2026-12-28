// Composition root: the only place in apps/worker allowed to import @ecomdy/database and @ecomdy/redis.
import { createCore, type Core, type OutboxPublisher } from '@ecomdy/core';
import { createMongo } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import { Queue } from 'bullmq';
import type { WorkerEnv } from '../config/env';

export interface Infrastructure {
  core: Core;
  publisher: OutboxPublisher;
  close(): Promise<void>;
}

export async function createInfrastructure(env: WorkerEnv): Promise<Infrastructure> {
  const mongo = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-worker',
  });
  const redis = createRedis(env.REDIS_URL, { connectionName: 'ecomdy-worker' });
  const keys = createKeys(env.APP_ENV);
  const core = createCore({
    mongo: mongo.client,
    db: mongo.db,
    redis,
    keys,
    now: () => new Date(),
  });
  const queue = new Queue('outbox', { connection: redis, prefix: keys.bullPrefix() });
  return {
    core,
    publisher: {
      publish: async (event) => {
        await queue.add(
          event.type,
          { eventId: event._id, payload: event.payload },
          { jobId: event._id, removeOnComplete: { age: 24 * 60 * 60 } },
        );
      },
    },
    close: async () => {
      await Promise.allSettled([queue.close(), mongo.close(), redis.quit()]);
    },
  };
}
