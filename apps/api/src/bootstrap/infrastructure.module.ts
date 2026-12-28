// Composition root: the only place in apps/api allowed to import @ecomdy/database and @ecomdy/redis.
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { isDeployedEnv } from '@ecomdy/config';
import { createCore } from '@ecomdy/core';
import { createMongo, verifyMongoReplicaSet, type MongoConnection } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { getEnv } from '../config/env';
import { ReadinessService } from './readiness.service';
import { CORE, KEYS, MONGO, REDIS } from './tokens';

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
      useFactory: async () => {
        const env = getEnv();
        const connection = await createMongo({
          uri: env.MONGODB_URI,
          dbName: env.MONGODB_DB,
          appName: 'ecomdy-api',
        });
        try {
          await verifyMongoReplicaSet(connection, {
            required: isDeployedEnv(env.APP_ENV),
            log: (message) => new Logger('MongoPreflight').log(message),
          });
        } catch (error) {
          await connection.close();
          throw error;
        }
        return connection;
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
        createCore({ db: mongo.db, redis, keys, now: () => new Date() }),
    },
    InfrastructureShutdown,
    ReadinessService,
  ],
  exports: [MONGO, REDIS, KEYS, CORE, ReadinessService],
})
export class InfrastructureModule {}
