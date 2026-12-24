import { ensureIndexes } from '../indexes';
import { auditIndexes } from '../modules/audit/indexes';
import { outboxIndexes } from '../modules/outbox/indexes';
import { webhookIndexes } from '../modules/webhooks/indexes';
import type { Migration } from '../migrate/types';

export const baselineInfrastructureIndexes: Migration = {
  id: '202612221200_baseline_infrastructure_indexes',
  description:
    'Indexes for outbox_events, webhook_events and audit_logs (ARCHITECTURE.md section 5).',
  async up(db) {
    await ensureIndexes(db, [...outboxIndexes, ...webhookIndexes, ...auditIndexes]);
  },
};
