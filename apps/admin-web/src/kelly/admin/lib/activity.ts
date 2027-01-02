/**
 * "Recent activity" on the Overview, read from the api's audit log (GET /staff/activity).
 * The api limits it to the requests this side may see. addActivity() only tells open lists to re-read.
 */
import { useSyncExternalStore } from 'react';
import { api } from './adminApi';
import type { AdminViewer, Agent, Conversation, ID } from '@/kelly/shared/types';
import {
  ESCALATION_OWNER,
  isEcomdyAppeal,
  isEscalatedToEcomdy,
  isShownTo,
  requestPath,
  requestTitle,
} from './request-access';

export type ActivityType =
  | 'new_request' // the chatbot passed it to the team
  | 'assigned'
  | 'replied'
  | 'note' // internal note
  | 'asked_info' // Ask for more info
  | 'solved'
  | 'added_to_chatbot' // Add to chatbot answers
  | 'escalated' // a partner person escalated it
  | 'auto_escalated' // late → escalated by the system
  | 'sent_back' // Ecomdy → partner
  | 'unblocked'
  | 'kept_blocked';

/** Who did it. */
export type ActivityActor =
  { kind: 'person'; agentId: ID } | { kind: 'chatbot' } | { kind: 'system' };

/** What addActivity takes. `time` defaults to now. */
export interface NewActivity {
  type: ActivityType;
  actor: ActivityActor;
  requestId: ID;
  requestTitle: string;
  /** The partner the request belongs to; null = an Ecomdy customer. */
  partnerId: ID | null;
  /** Who may see it (see "Privacy" above). Use audienceFor() to work it out. */
  visibleTo: { partner: boolean; ecomdy: boolean };
  /** "assigned" to someone else than the actor. */
  assigneeId?: ID;
  time?: string;
}

/** One row as a viewer sees it. */
export interface ActivityEvent {
  id: ID;
  type: ActivityType;
  /** "Hoa", "Chatbot", "System", or "Ecomdy team" (Ecomdy staff, seen by a partner). */
  actor: string;
  actorKind: 'person' | 'team' | 'chatbot' | 'system';
  /** The signed-in person did it. */
  isMe: boolean;
  requestId: ID;
  requestTitle: string;
  /** Partner name: only on Ecomdy's side (a partner never needs its own name). */
  partner: string | null;
  time: string;
  /** "assigned" to someone else: their name. */
  assignee?: string;
  /** Where the #id links. null when this viewer can't open the request any more (e.g. Ecomdy after Send back). */
  href: string | null;
}

// ---------- Change signal ----------

let version = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const notify = () => {
  version++;
  listeners.forEach((fn) => fn());
};

/** Changes after an action. Use it as an effect dependency to re-read. */
export function useActivityVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** The api records the event itself; this only makes lists re-read. Returns the same for Undo. */
export function addActivity(_event: NewActivity): () => void {
  notify();
  return notify;
}

/** Ecomdy staff do these to a partner's escalated request in front of the partner (chat + status). Everything else stays internal. */
const PARTNER_SEES_FROM_ECOMDY: ActivityType[] = ['replied', 'solved', 'sent_back'];

/** Who may see an event on this request, done by this side, right now (the request as it is after the action). */
export function audienceFor(
  type: ActivityType,
  actorSide: 'partner' | 'ecomdy' | 'bot',
  c: Conversation,
): NewActivity['visibleTo'] {
  const partnerRequest = c.partnerId !== null;
  const ecomdyAppeal = isEcomdyAppeal(c);
  const withEcomdy =
    isEscalatedToEcomdy(c) ||
    type === 'escalated' ||
    type === 'auto_escalated' ||
    type === 'sent_back';
  return {
    partner:
      partnerRequest &&
      !ecomdyAppeal &&
      (actorSide !== 'ecomdy' || PARTNER_SEES_FROM_ECOMDY.includes(type)),
    ecomdy: !partnerRequest || ecomdyAppeal || withEcomdy,
  };
}

/** Builds an event for an action the signed-in person just took on this request. */
export function activityFrom(
  viewer: AdminViewer,
  type: ActivityType,
  c: Conversation,
  assigneeId?: ID,
): NewActivity {
  return {
    type,
    actor: { kind: 'person', agentId: viewer.agentId },
    requestId: c.id,
    requestTitle: requestTitle(c),
    partnerId: c.partnerId,
    visibleTo: audienceFor(type, viewer.side, c),
    ...(assigneeId && assigneeId !== viewer.agentId ? { assigneeId } : {}),
  };
}

/** The system escalated a late request (lib/store's auto-escalation). */
export function autoEscalatedActivity(c: Conversation): NewActivity {
  return {
    type: 'auto_escalated',
    actor: { kind: 'system' },
    requestId: c.id,
    requestTitle: requestTitle(c),
    partnerId: c.partnerId,
    visibleTo: audienceFor('auto_escalated', 'bot', c),
    time: c.escalation?.at,
  };
}

function actorFor(
  id: ID | null,
  viewer: AdminViewer,
  agents: Agent[],
): Pick<ActivityEvent, 'actor' | 'actorKind' | 'isMe'> {
  if (!id) return { actor: 'Chatbot', actorKind: 'chatbot', isMe: false };
  const a = agents.find((x) => x.id === id);
  if (viewer.side === 'partner' && !a)
    return { actor: ESCALATION_OWNER, actorKind: 'team', isMe: false };
  return { actor: a?.firstName ?? 'Someone', actorKind: 'person', isMe: id === viewer.agentId };
}

// ---------- Loaded during the welcome after sign-in (with the Overview), so Recent activity opens filled ----------
let prefetchedActivity: { key: string; limit: number; items: ActivityEvent[] } | null = null;
const activityKey = (v: AdminViewer) =>
  v.side === 'ecomdy' ? `ecomdy:${v.agentId}` : `partner:${v.partnerId}:${v.agentId}`;
export function prefetchActivity(viewer: AdminViewer, limit: number): Promise<void> {
  const key = activityKey(viewer);
  prefetchedActivity = null;
  return getActivity(viewer, { limit }).then((items) => {
    prefetchedActivity = { key, limit, items };
  });
}
export const peekPrefetchedActivity = (
  viewer: AdminViewer,
  limit: number,
): ActivityEvent[] | null =>
  prefetchedActivity &&
  prefetchedActivity.key === activityKey(viewer) &&
  prefetchedActivity.limit === limit
    ? prefetchedActivity.items
    : null;
export const clearPrefetchedActivity = () => {
  prefetchedActivity = null;
};

export async function getActivity(
  viewer: AdminViewer,
  { limit = 8 }: { limit?: number } = {},
): Promise<ActivityEvent[]> {
  const [events, conversations, agents, partners] = await Promise.all([
    api.listActivity(limit),
    api.listConversations(viewer),
    api.listAgents(),
    api.listPartners(),
  ]);
  const open = new Map(conversations.filter((c) => isShownTo(viewer, c)).map((c) => [c.id, c]));
  return events.flatMap((e) => {
    const c = open.get(e.requestId);
    if (!c) return [];
    return [
      {
        id: e.id,
        type: e.type,
        ...actorFor(e.actorId, viewer, agents),
        requestId: e.requestId,
        requestTitle: requestTitle(c),
        partner:
          viewer.side === 'ecomdy'
            ? (partners.find((p) => p.id === c.partnerId)?.name ?? null)
            : null,
        time: e.at,
        ...(e.assigneeId && e.assigneeId !== e.actorId
          ? { assignee: agents.find((a) => a.id === e.assigneeId)?.firstName ?? 'someone' }
          : {}),
        href: requestPath(viewer, c),
      },
    ];
  });
}
