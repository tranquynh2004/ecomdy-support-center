import type { IndexSpec } from '../../indexes';
import { SAVED_REPLIES } from './documents';

export const savedReplyIndexes: readonly IndexSpec[] = [
  {
    collection: SAVED_REPLIES,
    keys: { seedKey: 1 },
    options: {
      name: 'seed_key_unique',
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
  },
  {
    collection: SAVED_REPLIES,
    keys: { partnerId: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_updated' },
  },
];
