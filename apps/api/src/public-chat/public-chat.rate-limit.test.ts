import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { PublicChatController } from './public-chat.module';
import {
  RateLimitGuard,
  type SecurityOptions,
  type SecurityStore,
} from '../security/security';

type ChatHandler =
  | PublicChatController['get']
  | PublicChatController['send']
  | PublicChatController['handoff'];

const options: SecurityOptions = {
  corsAllowlist: { matches: () => true },
};

function contextFor(
  handler: ChatHandler,
  response: { setHeader: (name: string, value: string) => void },
) {
  return {
    getClass: () => PublicChatController,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ ip: '127.0.0.1' }),
      getResponse: () => response,
    }),
  } as ExecutionContext;
}

function storeWithHit(hit: SecurityStore['hit']): SecurityStore {
  return {
    hit,
    begin: async () => ({ state: 'new' }),
    complete: async () => {},
    abandon: async () => {},
  };
}

describe('public chat rate limits', () => {
  it('keeps polling, sending and handoff in separate buckets', async () => {
    const counts = new Map<string, number>();
    const buckets: string[] = [];
    const store = storeWithHit(async (bucket) => {
      buckets.push(bucket);
      const count = (counts.get(bucket) ?? 0) + 1;
      counts.set(bucket, count);
      return { count, retryAfterSeconds: 60 };
    });
    const guard = new RateLimitGuard(new Reflector(), options, store);
    const response = { setHeader: vi.fn() };
    const pollContext = contextFor(PublicChatController.prototype.get, response);
    const sendContext = contextFor(PublicChatController.prototype.send, response);
    const handoffContext = contextFor(PublicChatController.prototype.handoff, response);

    for (let poll = 0; poll < 48; poll += 1)
      await expect(guard.canActivate(pollContext)).resolves.toBe(true);
    await expect(guard.canActivate(sendContext)).resolves.toBe(true);
    await expect(guard.canActivate(handoffContext)).resolves.toBe(true);
    await expect(guard.canActivate(handoffContext)).resolves.toBe(true);

    expect(new Set(buckets)).toEqual(
      new Set([
        'PublicChatController.get',
        'PublicChatController.send',
        'PublicChatController.handoff',
      ]),
    );
    expect(counts.get('PublicChatController.get')).toBe(48);
    expect(counts.get('PublicChatController.handoff')).toBe(2);
  });

  it('returns Retry-After when handoff exceeds its limit', async () => {
    const store = storeWithHit(async () => ({ count: 31, retryAfterSeconds: 37 }));
    const guard = new RateLimitGuard(new Reflector(), options, store);
    const response = { setHeader: vi.fn() };

    await expect(
      guard.canActivate(contextFor(PublicChatController.prototype.handoff, response)),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '37');
  });
});
