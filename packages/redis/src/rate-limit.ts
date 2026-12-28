import type { Redis } from 'ioredis';

const HIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('TTL', KEYS[1]) }
`;

export async function hitRateLimit(
  redis: Redis,
  key: string,
  windowSeconds: number,
): Promise<{ count: number; retryAfterSeconds: number }> {
  const [count, ttl] = (await redis.eval(HIT, 1, key, windowSeconds)) as [number, number];
  return { count, retryAfterSeconds: Math.max(ttl, 1) };
}
