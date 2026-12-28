// Composition root: the only place in apps/api allowed to import @ecomdy/database and @ecomdy/redis.
import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createCore } from '@ecomdy/core';
import { createMongo, type MongoConnection } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { getEnv } from '../config/env';
import { ReadinessService } from './readiness.service';
import { createSecurityStore } from './security-store';
import { CORE, KEYS, MONGO, REDIS, SECURITY_STORE } from './tokens';

class InfrastructureShutdown implements OnApplicationShutdown {
  constructor(
    @Inject(MONGO) private readonly mongo: MongoConnection,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.mongo.close(), this.redis.quit()]);
  }
}

@Global()
@Module({
  providers: [
    {
      provide: MONGO,
      useFactory: () => {
        const env = getEnv();
        return createMongo({ uri: env.MONGODB_URI, dbName: env.MONGODB_DB, appName: 'ecomdy-api' });
      },
    },
    {
      provide: REDIS,
      useFactory: () => createRedis(getEnv().REDIS_URL, { connectionName: 'ecomdy-api' }),
    },
    { provide: KEYS, useFactory: () => createKeys(getEnv().APP_ENV) },
    {
      provide: CORE,
      inject: [MONGO, REDIS, KEYS],
      useFactory: (mongo: MongoConnection, redis: Redis, keys: ReturnType<typeof createKeys>) =>
        createCore({ mongo: mongo.client, db: mongo.db, redis, keys, now: () => new Date() }),
    },
    { provide: SECURITY_STORE, inject: [REDIS, KEYS], useFactory: createSecurityStore },
    InfrastructureShutdown,
    ReadinessService,
  ],
  exports: [MONGO, REDIS, KEYS, CORE, SECURITY_STORE, ReadinessService],
})
export class InfrastructureModule {}
