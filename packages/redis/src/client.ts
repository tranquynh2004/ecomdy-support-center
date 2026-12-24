import { Redis } from 'ioredis';

/** Only apps' composition roots (src/bootstrap) and @ecomdy/core may call this. */
export function createRedis(url: string, options: { connectionName: string }): Redis {
  return new Redis(url, {
    connectionName: options.connectionName,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
  });
}

export async function pingRedis(redis: Redis): Promise<boolean> {
  try {
    return (await redis.ping()) === 'PONG';
  } catch {
    return false;
  }
}
