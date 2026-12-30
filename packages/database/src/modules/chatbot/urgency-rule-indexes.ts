import type { IndexSpec } from '../../indexes';
import { URGENCY_RULES } from './urgency-rule-documents';

export const urgencyRuleIndexes: readonly IndexSpec[] = [
  {
    collection: URGENCY_RULES,
    keys: { seedKey: 1 },
    options: {
      name: 'seed_key_unique',
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
  },
  {
    collection: URGENCY_RULES,
    keys: { partnerId: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_updated' },
  },
];
