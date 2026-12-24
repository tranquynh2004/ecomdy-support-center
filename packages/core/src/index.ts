import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import type { Keys } from '@ecomdy/redis';

export * from './shared/scope';
export * from './shared/errors';

/** Everything a use case may touch. Built once per process in each app's src/bootstrap. */
export interface CoreDeps {
  db: Db;
  redis: Redis;
  keys: Keys;
  now: () => Date;
}

/**
 * Composition root for business modules. Modules are added under src/modules/<name>
 * (domain, application, infrastructure, index.ts) and registered here.
 */
export function createCore(deps: CoreDeps) {
  return { deps };
}
export type Core = ReturnType<typeof createCore>;
