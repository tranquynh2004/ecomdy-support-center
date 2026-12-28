import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { DomainError } from '../../shared/errors';
import { withTransaction } from '../../shared/transaction';
import type { OutboxService } from '../outbox';

export interface WebhookRequest {
  rawBody: Buffer;
  headers: Readonly<Record<string, string | string[] | undefined>>;
}

export interface SignatureVerifier {
  verify(request: WebhookRequest): boolean | Promise<boolean>;
}

export interface WebhookEventData {
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface WebhookProvider {
  name: string;
  verifier: SignatureVerifier;
  parse(rawBody: Buffer): WebhookEventData;
}

export interface WebhookEventDocument extends WebhookEventData {
  _id: string;
  provider: string;
  status: 'RECEIVED';
  receivedAt: Date;
}

const EVENT_ID = /^[A-Za-z0-9_.:@-]{1,200}$/;

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

export function createWebhookService(deps: {
  mongo: MongoClient;
  db: Db;
  now: () => Date;
  outbox: OutboxService;
}) {
  const events = deps.db.collection<WebhookEventDocument>('webhook_events');

  return {
    async ingest(
      provider: WebhookProvider,
      request: WebhookRequest,
    ): Promise<{ duplicate: boolean }> {
      if (!(await provider.verifier.verify(request)))
        throw new DomainError('UNAUTHENTICATED', 'Invalid webhook signature.');

      const event = provider.parse(request.rawBody);
      if (!EVENT_ID.test(event.eventId))
        throw new DomainError('VALIDATION_FAILED', 'Invalid webhook event id.');

      try {
        await withTransaction(deps.mongo, async (session) => {
          const _id = randomUUID();
          await events.insertOne(
            { ...event, _id, provider: provider.name, status: 'RECEIVED', receivedAt: deps.now() },
            { session },
          );
          await deps.outbox.enqueue(session, {
            type: `webhook.${provider.name}.received`,
            payload: { webhookEventId: _id },
            dedupeKey: `webhook:${provider.name}:${event.eventId}`,
          });
        });
      } catch (error) {
        if (isDuplicateKey(error)) return { duplicate: true };
        throw error;
      }
      return { duplicate: false };
    },
  };
}
export type WebhookService = ReturnType<typeof createWebhookService>;
