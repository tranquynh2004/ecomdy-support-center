import type { IndexSpec } from '../../indexes';
import { ACCOUNT_BLOCKS, APPEALS } from './documents';

export const appealIndexes: readonly IndexSpec[] = [
  {
    collection: ACCOUNT_BLOCKS,
    keys: { seedKey: 1 },
    options: {
      name: 'seed_key_unique',
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
  },
  {
    collection: ACCOUNT_BLOCKS,
    keys: { accountId: 1 },
    options: { name: 'account_id_blocked_at' },
  },
  {
    collection: ACCOUNT_BLOCKS,
    keys: { accountId: 1, blockedAt: -1, _id: -1 },
    options: { name: 'account_latest_block' },
  },
  {
    collection: APPEALS,
    keys: { seedKey: 1 },
    options: {
      name: 'seed_key_unique',
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
  },
  {
    collection: APPEALS,
    keys: { blockId: 1 },
    options: { name: 'block_unique', unique: true },
  },
  {
    collection: APPEALS,
    keys: { blockedBy: 1, partnerId: 1, status: 1, sentAt: -1, _id: -1 },
    options: { name: 'scope_status_sent' },
  },
  {
    collection: APPEALS,
    keys: { conversationId: 1 },
    options: { name: 'conversation_unique', unique: true },
  },
];
