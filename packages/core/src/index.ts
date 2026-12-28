import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import type { Keys } from '@ecomdy/redis';
import { createHelpCenterService, createMongoHelpCenterRepository } from './modules/help-center';

export * from './shared/scope';
export * from './shared/errors';
export * from './modules/help-center';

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
  return {
    deps,
    helpCenter: createHelpCenterService(createMongoHelpCenterRepository(deps.db)),
  };
}
export type Core = ReturnType<typeof createCore>;
