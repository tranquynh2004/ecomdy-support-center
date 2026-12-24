import type { IndexSpec } from '../../indexes';

export const auditIndexes: readonly IndexSpec[] = [
  {
    collection: 'audit_logs',
    keys: { 'entity.type': 1, 'entity.id': 1, at: -1 },
    options: { name: 'entity_at' },
  },
  { collection: 'audit_logs', keys: { 'actor.id': 1, at: -1 }, options: { name: 'actor_at' } },
];
