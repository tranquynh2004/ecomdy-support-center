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
import {
  createMongoTeamSettingsRepository,
  createTeamSettingsService,
} from './modules/team-settings';
import {
  can,
  createIdentityAuthService,
  createStaffAccountsService,
  createStaffDirectoryService,
} from './modules/identity';
import { createAppealsService, createMongoAppealRepository } from './modules/appeals';
import {
  createMongoNotificationRepository,
  createNotificationsService,
} from './modules/notifications';

export * from './shared/scope';
export * from './shared/errors';
export * from './modules/identity';
export * from './modules/conversations';
export * from './modules/appeals';
export * from './modules/notifications';
export * from './modules/chatbot';
export * from './modules/saved-replies';
export * from './modules/team-settings';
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
  const conversations = createConversationsService(
    createMongoConversationRepository({ ...deps, audit, outbox }),
  );
  const notifications = createNotificationsService(
    createMongoNotificationRepository({ ...deps, audit }),
    {
      list: async (principal) => {
        const items = [];
        let cursor: string | undefined;
        for (let page = 0; page < 100; page += 1) {
          const result = await conversations.list(principal, { limit: 100, cursor });
          items.push(...result.data);
          if (!result.meta.hasMore) return items;
          if (!result.meta.nextCursor)
            throw new Error('Conversation notification source returned no next cursor.');
          cursor = result.meta.nextCursor;
        }
        throw new Error('Conversation notification source exceeded the maximum page count.');
      },
    },
  );
  const appeals = createAppealsService(createMongoAppealRepository({ ...deps, audit, outbox }), {
    getCustomer: (tokenHash, id) => conversations.getCustomer(tokenHash, id),
    getStaff: async (principal, id) => conversations.get(principal, id),
    attachCustomerAppeal: (tokenHash, conversationId, appealId, requestId) =>
      conversations.attachCustomerAppeal(tokenHash, conversationId, appealId, requestId),
    applyAppealDecision: (principal, conversationId, appealId, text, requestId) =>
      conversations.applyAppealDecision(principal, conversationId, appealId, text, requestId),
  });
  return {
    deps,
    identity: {
      can,
      auth: createIdentityAuthService({ ...deps, audit }),
      team: createStaffDirectoryService(deps.db),
      accounts: createStaffAccountsService({ ...deps, audit }),
    },
    helpCenter: createHelpCenterService(
      createMongoHelpCenterRepository(deps.db, { ...deps, audit, outbox }),
    ),
    conversations,
    appeals,
    notifications,
    botAnswers: createBotAnswersService(
      createMongoBotAnswerRepository({ ...deps, audit, outbox }),
      deps.now,
    ),
    savedReplies: createSavedRepliesService(
      createMongoSavedReplyRepository({ ...deps, audit, outbox }),
    ),
    teamSettings: createTeamSettingsService(
      createMongoTeamSettingsRepository({ ...deps, audit, outbox }),
    ),
    audit,
    outbox,
    webhooks: createWebhookService({ ...deps, outbox }),
  };
}
export type Core = ReturnType<typeof createCore>;
