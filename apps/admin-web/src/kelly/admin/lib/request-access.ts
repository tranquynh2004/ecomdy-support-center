import type { AdminViewer, Conversation } from '@/kelly/shared/types';

export const ESCALATION_OWNER = 'Ecomdy team';

/** A partner request that is with Ecomdy because it was escalated. Stays so once solved. */
export const isEscalatedToEcomdy = (c: Conversation) =>
  c.partnerId !== null && c.handledBy === 'ecomdy' && c.escalation?.state === 'escalated';

/** An appeal of a block Ecomdy placed (the api routes those to Ecomdy). */
export const isEcomdyAppeal = (c: Conversation) => c.appealId !== null && c.handledBy === 'ecomdy';

/** Should this viewer see the request at all? */
export function isShownTo(viewer: AdminViewer, c: Conversation): boolean {
  if (c.status === 'bot_answering') return false;
  if (viewer.side === 'ecomdy')
    return c.partnerId === null || isEscalatedToEcomdy(c) || isEcomdyAppeal(c);
  return !(c.appealId && c.handledBy !== viewer.side);
}

export type EcomdySection = 'inbox' | 'escalated' | 'appeals';

/** Ecomdy's three lists. Each request belongs to exactly one. */
export function ecomdySection(c: Conversation): EcomdySection {
  if (isEcomdyAppeal(c)) return 'appeals';
  return c.partnerId !== null ? 'escalated' : 'inbox';
}

/** Where a request opens. */
export function requestPath(viewer: AdminViewer, c: Conversation): string {
  if (viewer.side === 'partner') return `/admin/requests/${c.id}`;
  const section = ecomdySection(c);
  return `/ecomdy/${section === 'inbox' ? 'requests' : section}/${c.id}`;
}

/** The customer's first message (what they asked the bot). */
export const firstCustomerMessage = (c: Conversation) =>
  c.messages.find((m) => m.from === 'customer')?.text ?? '';

/** Short title; falls back to the customer's first message when the request has none. */
export const requestTitle = (c: Conversation) =>
  c.title?.trim() || firstCustomerMessage(c) || '(No message)';
