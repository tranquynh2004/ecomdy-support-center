import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

export const fingerprint = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

/** True the first time a key is seen within the TTL. Fast-path dedupe only; the database stays authoritative. */
export async function claimOnce(redis: Redis, key: string, ttlSeconds: number): Promise<boolean> {
  return (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
}

export type IdempotencyState =
  | { state: 'new' }
  | { state: 'in_progress' }
  | { state: 'conflict' }
  | { state: 'done'; response: string };

interface Record {
  fingerprint: string;
  status: 'in_progress' | 'done';
  response?: string;
}

/** Idempotency-Key support for HTTP POST (API_CONTRACTS.md section 5). */
export async function beginIdempotent(
  redis: Redis,
  key: string,
  requestFingerprint: string,
  ttlSeconds: number,
): Promise<IdempotencyState> {
  const fresh: Record = { fingerprint: requestFingerprint, status: 'in_progress' };
  if ((await redis.set(key, JSON.stringify(fresh), 'EX', ttlSeconds, 'NX')) === 'OK')
    return { state: 'new' };
  const raw = await redis.get(key);
  if (!raw) return beginIdempotent(redis, key, requestFingerprint, ttlSeconds);
  const existing = JSON.parse(raw) as Record;
  if (existing.fingerprint !== requestFingerprint) return { state: 'conflict' };
  if (existing.status === 'done' && existing.response !== undefined)
    return { state: 'done', response: existing.response };
  return { state: 'in_progress' };
}

export async function completeIdempotent(
  redis: Redis,
  key: string,
  requestFingerprint: string,
  response: string,
  ttlSeconds: number,
): Promise<void> {
  const done: Record = { fingerprint: requestFingerprint, status: 'done', response };
  await redis.set(key, JSON.stringify(done), 'EX', ttlSeconds);
}

export async function abandonIdempotent(redis: Redis, key: string): Promise<void> {
  await redis.del(key);
}
