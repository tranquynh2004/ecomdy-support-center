import type { IndexSpec } from '../../indexes';
import { NOTIFICATION_READS } from './documents';

export const notificationIndexes: readonly IndexSpec[] = [
  {
    collection: NOTIFICATION_READS,
    keys: { agentId: 1, notificationKey: 1 },
    options: { name: 'agent_notification_unique', unique: true },
  },
  {
    collection: NOTIFICATION_READS,
    keys: { partnerId: 1, agentId: 1, readAt: -1 },
    options: { name: 'scope_agent_read_at' },
  },
];
