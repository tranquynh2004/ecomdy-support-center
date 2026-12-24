import { Inject, Injectable } from '@nestjs/common';
import { pingMongo, type MongoConnection } from '@ecomdy/database';
import { pingRedis } from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import { MONGO, REDIS } from './tokens';

@Injectable()
export class ReadinessService {
  constructor(
    @Inject(MONGO) private readonly mongo: MongoConnection,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async check(): Promise<{ mongo: boolean; redis: boolean }> {
    const [mongo, redis] = await Promise.all([pingMongo(this.mongo.db), pingRedis(this.redis)]);
    return { mongo, redis };
  }
}
