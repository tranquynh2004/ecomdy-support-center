import { randomUUID } from 'node:crypto';
import type { ClientSession, Db } from 'mongodb';

export interface AuditEntry {
  actor: { type: 'STAFF' | 'AI_AGENT' | 'SYSTEM'; id: string };
  action: string;
  entity: { type: string; id: string };
  requestId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AuditDocument extends AuditEntry {
  _id: string;
  at: Date;
}

export function createAuditService(deps: { db: Db; now: () => Date }) {
  const logs = deps.db.collection<AuditDocument>('audit_logs');
  return {
    async record(entry: AuditEntry, session?: ClientSession): Promise<string> {
      const _id = randomUUID();
      await logs.insertOne({ ...entry, _id, at: deps.now() }, { session, ignoreUndefined: true });
      return _id;
    },
  };
}
export type AuditService = ReturnType<typeof createAuditService>;
