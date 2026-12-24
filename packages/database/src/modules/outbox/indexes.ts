import type { IndexSpec } from '../../indexes';

const SEVEN_DAYS = 7 * 24 * 60 * 60;

export const outboxIndexes: readonly IndexSpec[] = [
  {
    collection: 'outbox_events',
    keys: { status: 1, availableAt: 1 },
    options: { name: 'status_availableAt' },
  },
  {
    collection: 'outbox_events',
    keys: { status: 1, leaseExpiresAt: 1 },
    options: { name: 'status_leaseExpiresAt' },
  },
  {
    collection: 'outbox_events',
    keys: { dedupeKey: 1 },
    options: {
      name: 'dedupeKey_unique',
      unique: true,
      partialFilterExpression: { dedupeKey: { $type: 'string' } },
    },
  },
  {
    collection: 'outbox_events',
    keys: { publishedAt: 1 },
    options: { name: 'publishedAt_ttl', expireAfterSeconds: SEVEN_DAYS },
  },
];
