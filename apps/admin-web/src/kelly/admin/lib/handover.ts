import type { Conversation } from '@/kelly/shared/types';

/** The moment the chatbot handed it over: the last message before the first staff reply. */
export function handoverAt(c: Conversation): string {
  const firstStaff = c.messages.findIndex((m) => m.from === 'team');
  const before = firstStaff === -1 ? c.messages : c.messages.slice(0, firstStaff);
  return before.at(-1)?.sentAt ?? c.createdAt;
}
