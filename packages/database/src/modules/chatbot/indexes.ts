import type { IndexSpec } from '../../indexes';
import { BOT_ANSWERS } from './documents';

export const botAnswerIndexes: readonly IndexSpec[] = [
  {
    collection: BOT_ANSWERS,
    keys: { seedKey: 1 },
    options: {
      name: 'seed_key_unique',
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
  },
  {
    collection: BOT_ANSWERS,
    keys: { partnerId: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_updated' },
  },
  {
    collection: BOT_ANSWERS,
    keys: { partnerId: 1, technical: 1, active: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_technical_active_updated' },
  },
];
