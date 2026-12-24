import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

/**
 * Distributed lock for EFFICIENCY only. Correctness must come from MongoDB conditional updates (INV-6).
 * Release and extend compare the token so a slow holder can never free someone else's lock.
 */
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
const EXTEND = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;

export interface Lock {
  readonly key: string;
  readonly token: string;
  extend(ttlMs: number): Promise<boolean>;
  release(): Promise<boolean>;
}

export async function acquireLock(redis: Redis, key: string, ttlMs: number): Promise<Lock | null> {
  const token = randomUUID();
  const ok = await redis.set(key, token, 'PX', ttlMs, 'NX');
  if (ok !== 'OK') return null;
  return {
    key,
    token,
    extend: async (ms) => (await redis.eval(EXTEND, 1, key, token, String(ms))) === 1,
    release: async () => (await redis.eval(RELEASE, 1, key, token)) === 1,
  };
}

export async function withLock<T>(
  redis: Redis,
  key: string,
  ttlMs: number,
  fn: (lock: Lock) => Promise<T>,
): Promise<{ acquired: true; value: T } | { acquired: false }> {
  const lock = await acquireLock(redis, key, ttlMs);
  if (!lock) return { acquired: false };
  try {
    return { acquired: true, value: await fn(lock) };
  } finally {
    await lock.release();
  }
}
