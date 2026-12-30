import type { Db, MongoClient } from 'mongodb';
import type { Redis } from 'ioredis';
import type { Keys } from '@ecomdy/redis';
import { createAuditService } from './modules/audit';
import { createOutboxService } from './modules/outbox';
import { createWebhookService } from './modules/webhooks';
import { createHelpCenterService, createMongoHelpCenterRepository } from './modules/help-center';
import {
  createConversationsService,
  createMongoConversationRepository,
} from './modules/conversations';
import { createBotAnswersService, createMongoBotAnswerRepository } from './modules/chatbot';
import {
  createSavedRepliesService,
  createMongoSavedReplyRepository,
} from './modules/saved-replies';
import { can, createIdentityAuthService, createStaffDirectoryService } from './modules/identity';

export * from './shared/scope';
export * from './shared/errors';
export * from './modules/identity';
export * from './modules/conversations';
export * from './modules/chatbot';
export * from './modules/saved-replies';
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
  const audit = createAuditService(deps);
  return {
    deps,
    identity: {
      can,
      auth: createIdentityAuthService({ ...deps, audit }),
      team: createStaffDirectoryService(deps.db),
    },
    helpCenter: createHelpCenterService(createMongoHelpCenterRepository(deps.db)),
    conversations: createConversationsService(
      createMongoConversationRepository({ ...deps, audit, outbox }),
    ),
    botAnswers: createBotAnswersService(createMongoBotAnswerRepository(deps.db)),
    savedReplies: createSavedRepliesService(createMongoSavedReplyRepository(deps.db)),
    audit,
    outbox,
    webhooks: createWebhookService({ ...deps, outbox }),
  };
}
export type Core = ReturnType<typeof createCore>;
