import type { IndexSpec } from '../../indexes';

// Retention must exceed the provider's retry window (INV-8). Revisit per provider.
const THIRTY_DAYS = 30 * 24 * 60 * 60;

export const webhookIndexes: readonly IndexSpec[] = [
  {
    collection: 'webhook_events',
    keys: { provider: 1, eventId: 1 },
    options: { name: 'provider_eventId_unique', unique: true },
  },
  {
    collection: 'webhook_events',
    keys: { status: 1, receivedAt: 1 },
    options: { name: 'status_receivedAt' },
  },
  {
    collection: 'webhook_events',
    keys: { receivedAt: 1 },
    options: { name: 'receivedAt_ttl', expireAfterSeconds: THIRTY_DAYS },
  },
];
