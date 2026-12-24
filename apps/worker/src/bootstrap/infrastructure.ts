// Composition root: the only place in apps/worker allowed to import @ecomdy/database and @ecomdy/redis.
import { createCore, type Core } from '@ecomdy/core';
import { createMongo } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { WorkerEnv } from '../config/env';

export interface Infrastructure {
  core: Core;
  close(): Promise<void>;
}

export async function createInfrastructure(env: WorkerEnv): Promise<Infrastructure> {
  const mongo = await createMongo({
    uri: env.MONGODB_URI,
    dbName: env.MONGODB_DB,
    appName: 'ecomdy-worker',
  });
  const redis = createRedis(env.REDIS_URL, { connectionName: 'ecomdy-worker' });
  const core = createCore({
    db: mongo.db,
    redis,
    keys: createKeys(env.APP_ENV),
    now: () => new Date(),
  });
  return {
    core,
    close: async () => {
      await Promise.allSettled([mongo.close(), redis.quit()]);
    },
  };
}
