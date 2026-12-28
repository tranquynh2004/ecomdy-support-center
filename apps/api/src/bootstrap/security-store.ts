import {
  abandonIdempotent,
  beginIdempotent,
  completeIdempotent,
  hitRateLimit,
  type Keys,
} from '@ecomdy/redis';
import type { Redis } from 'ioredis';
import type { SecurityStore } from '../security/security';

export function createSecurityStore(redis: Redis, keys: Keys): SecurityStore {
  return {
    hit: (bucket, clientHash, windowSeconds) =>
      hitRateLimit(redis, keys.httpRateLimit(bucket, clientHash), windowSeconds),
    begin: (scope, key, print, ttlSeconds) =>
      beginIdempotent(redis, keys.httpIdempotency(scope, key), print, ttlSeconds),
    complete: (scope, key, print, response, ttlSeconds) =>
      completeIdempotent(redis, keys.httpIdempotency(scope, key), print, response, ttlSeconds),
    abandon: (scope, key) => abandonIdempotent(redis, keys.httpIdempotency(scope, key)),
  };
}
