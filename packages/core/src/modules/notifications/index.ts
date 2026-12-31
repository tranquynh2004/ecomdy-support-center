import type { StaffNotificationKind, StaffConversationSummary } from '@ecomdy/contracts';
import type { NotificationReadDoc } from '@ecomdy/database';
import { NOTIFICATION_READS } from '@ecomdy/database';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { can } from '../identity';
import type { AuditService } from '../audit';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import { withTransaction } from '../../shared/transaction';

interface NotificationCandidate {
  key: string;
  kind: StaffNotificationKind;
  title: string;
  requestId: string;
  requestTitle: string;
  at: string;
}

export interface NotificationRepository {
  readKeys(principal: Principal, keys: string[]): Promise<Set<string>>;
  markRead(principal: Principal, keys: string[], requestId?: string): Promise<number>;
}

export function createMongoNotificationRepository(deps: {
  db: Db;
  mongo: MongoClient;
  audit: AuditService;
  now: () => Date;
}): NotificationRepository {
  const reads = deps.db.collection<NotificationReadDoc>(NOTIFICATION_READS);
  return {
    async readKeys(principal, keys) {
      if (principal.type !== 'STAFF')
        throw new DomainError('FORBIDDEN', 'Staff access is required.');
      const scope = scopeOf(principal);
      const docs = await reads
        .find({
          agentId: new ObjectId(principal.agentId),
          partnerId: scope.partnerId ? new ObjectId(scope.partnerId) : null,
          notificationKey: { $in: keys },
        })
        .project<{ notificationKey: string }>({ notificationKey: 1 })
        .toArray();
      return new Set(docs.map((doc) => doc.notificationKey));
    },
    async markRead(principal, keys, requestId) {
      if (principal.type !== 'STAFF')
        throw new DomainError('FORBIDDEN', 'Staff access is required.');
      const scope = scopeOf(principal);
      const agentId = new ObjectId(principal.agentId);
      const partnerId = scope.partnerId ? new ObjectId(scope.partnerId) : null;
      const now = deps.now();
      await withTransaction(deps.mongo, async (session) => {
        for (const notificationKey of keys) {
          await reads.updateOne(
            { agentId, partnerId, notificationKey },
            {
              $setOnInsert: {
                _id: new ObjectId(),
                agentId,
                partnerId,
                notificationKey,
                readAt: now,
              },
            },
            { upsert: true, session },
          );
        }
        await deps.audit.record(
          {
            actor: { type: 'STAFF', id: principal.agentId },
            action: 'notification.marked_read',
            entity: { type: 'staff_user', id: principal.agentId },
            ...(requestId ? { requestId } : {}),
            metadata: { count: keys.length, side: scope.side },
          },
          session,
        );
      });
      return keys.length;
    },
  };
}

function isOpen(conversation: StaffConversationSummary): boolean {
  return conversation.status !== 'SOLVED' && conversation.status !== 'CLOSED';
}

function candidatesFor(
  principal: Principal,
  conversations: StaffConversationSummary[],
): NotificationCandidate[] {
  if (principal.type !== 'STAFF') throw new DomainError('FORBIDDEN', 'Staff access is required.');
  const out: NotificationCandidate[] = [];
  for (const conversation of conversations) {
    const assignedToMe = conversation.assigneeId === principal.agentId;
    const escalatedToEcomdy =
      principal.side === 'ECOMDY' &&
      conversation.handledBy === 'ECOMDY' &&
      conversation.escalation?.state === 'ESCALATED';
    const sentBackToPartner =
      principal.side === 'PARTNER' &&
      conversation.partnerId === principal.partnerId &&
      conversation.escalation?.state === 'SENT_BACK';
    const kind: StaffNotificationKind | null = !isOpen(conversation)
      ? null
      : conversation.appealId
        ? 'appeal'
        : escalatedToEcomdy
          ? 'escalated'
          : sentBackToPartner
            ? 'sent_back'
            : assignedToMe && conversation.status === 'WAITING_FOR_TEAM'
              ? 'replied'
              : assignedToMe && conversation.urgency === 'URGENT'
                ? 'urgent'
                : assignedToMe
                  ? 'assigned'
                  : null;
    if (!kind) continue;
    const title: Record<StaffNotificationKind, string> = {
      urgent: 'New urgent request',
      assigned: 'Assigned to you',
      replied: 'Customer replied',
      escalated: 'Escalated to Ecomdy',
      sent_back: 'Sent back to your team',
      appeal: 'Appeal received',
    };
    const at = conversation.updatedAt;
    out.push({
      key: `${kind}:${conversation.id}:${at}`,
      kind,
      title: title[kind],
      requestId: conversation.id,
      requestTitle: conversation.title ?? conversation.summary ?? 'Support request',
      at,
    });
  }
  return out.sort((left, right) => right.at.localeCompare(left.at)).slice(0, 100);
}

export function createNotificationsService(
  repository: NotificationRepository,
  conversations: { list(principal: Principal): Promise<StaffConversationSummary[]> },
) {
  async function candidates(principal: Principal): Promise<NotificationCandidate[]> {
    if (
      !can(principal, 'READ', {
        kind: 'conversation',
        partnerId: scopeOf(principal).partnerId,
        handledBy: scopeOf(principal).side,
      })
    )
      throw new DomainError('FORBIDDEN', 'Not allowed to read notifications.');
    return candidatesFor(principal, await conversations.list(principal));
  }

  return {
    async list(principal: Principal) {
      const notices = await candidates(principal);
      const read = await repository.readKeys(
        principal,
        notices.map((notice) => notice.key),
      );
      return notices.map((notice) => ({ ...notice, isRead: read.has(notice.key) }));
    },
    async markRead(principal: Principal, keys: string[], requestId?: string) {
      const allowed = new Set((await candidates(principal)).map((notice) => notice.key));
      if (keys.some((key) => !allowed.has(key)))
        throw new DomainError('FORBIDDEN', 'One or more notifications are outside your scope.');
      return { updated: await repository.markRead(principal, [...new Set(keys)], requestId) };
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
