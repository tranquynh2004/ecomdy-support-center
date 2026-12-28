import type { Db, MongoClient } from 'mongodb';
import type { Redis } from 'ioredis';
import type { Keys } from '@ecomdy/redis';
import { createAuditService } from './modules/audit';
import { createOutboxService } from './modules/outbox';
import { createWebhookService } from './modules/webhooks';
import { createHelpCenterService, createMongoHelpCenterRepository } from './modules/help-center';

export * from './shared/scope';
export * from './shared/errors';
export * from './modules/help-center';
export * from './shared/transaction';
export * from './modules/outbox';
export * from './modules/webhooks';
export * from './modules/audit';

/** Everything a use case may touch. Built once per process in each app's src/bootstrap. */
export interface CoreDeps {
  mongo: MongoClient;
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
  const outbox = createOutboxService(deps);
  return {
    deps,
    helpCenter: createHelpCenterService(createMongoHelpCenterRepository(deps.db)),
    audit: createAuditService(deps),
    outbox,
    webhooks: createWebhookService({ ...deps, outbox }),
  };
}
export type Core = ReturnType<typeof createCore>;
