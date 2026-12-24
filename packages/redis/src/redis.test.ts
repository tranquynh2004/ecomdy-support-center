import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  abandonIdempotent,
  beginIdempotent,
  claimOnce,
  completeIdempotent,
  fingerprint,
} from './idempotency';
import { createKeys } from './keys';
import { acquireLock, withLock } from './lock';

const url = process.env.REDIS_URL;
const keys = createKeys('test');

describe('createKeys', () => {
  it('builds namespaced keys and rejects unsafe parts', () => {
    expect(keys.session('abc')).toBe('ecomdy:test:auth:session:abc');
    expect(keys.bullPrefix()).toBe('ecomdy:test:bull');
    expect(() => keys.session('a b')).toThrow();
    expect(() => keys.lock('conversation', '*')).toThrow();
  });
});

describe.skipIf(!url)('redis helpers (needs REDIS_URL)', () => {
  let redis: Redis;
  const run = `t${Date.now()}`;
  beforeAll(() => {
    redis = new Redis(url as string);
  });
  afterAll(async () => {
    await redis.quit();
  });

  it('lock: only one holder, token-checked release', async () => {
    const key = keys.lock('conversation', `${run}-a`);
    const first = await acquireLock(redis, key, 5_000);
    expect(first).not.toBeNull();
    expect(await acquireLock(redis, key, 5_000)).toBeNull();
    await redis.set(key, 'someone-else', 'PX', 5_000); // simulate lease lost and re-taken
    expect(await first?.release()).toBe(false);
    expect(await redis.get(key)).toBe('someone-else');
    await redis.del(key);
  });

  it('withLock runs once and reports contention', async () => {
    const key = keys.lock('conversation', `${run}-b`);
    const outer = await withLock(redis, key, 5_000, async () => {
      const inner = await withLock(redis, key, 5_000, async () => 'never');
      return inner.acquired;
    });
    expect(outer).toEqual({ acquired: true, value: false });
  });

  it('claimOnce is true only the first time', async () => {
    const key = keys.webhookIdempotency('lark', `${run}-evt`);
    expect(await claimOnce(redis, key, 30)).toBe(true);
    expect(await claimOnce(redis, key, 30)).toBe(false);
  });

  it('idempotent POST: new -> in_progress -> done, and conflict on different body', async () => {
    const key = keys.httpIdempotency('chat', `${run}-k1`);
    const fp = fingerprint('{"text":"hi"}');
    expect(await beginIdempotent(redis, key, fp, 30)).toEqual({ state: 'new' });
    expect(await beginIdempotent(redis, key, fp, 30)).toEqual({ state: 'in_progress' });
    expect(await beginIdempotent(redis, key, fingerprint('{"text":"other"}'), 30)).toEqual({
      state: 'conflict',
    });
    await completeIdempotent(redis, key, fp, '{"data":1}', 30);
    expect(await beginIdempotent(redis, key, fp, 30)).toEqual({
      state: 'done',
      response: '{"data":1}',
    });
    await abandonIdempotent(redis, key);
    expect(await beginIdempotent(redis, key, fp, 30)).toEqual({ state: 'new' });
    await redis.del(key);
  });
});
