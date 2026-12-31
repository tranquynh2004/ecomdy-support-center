import type {
  AdminViewer,
  Conversation,
  ID,
  ReplyDue,
  ReplyTimeTarget,
} from '@/kelly/shared/types';

export class NotFoundError extends Error {}
export class NotAllowedError extends Error {}

export function canSee(viewer: AdminViewer, conversation: Conversation): boolean {
  if (viewer.side === 'partner') return conversation.partnerId === viewer.partnerId;
  return conversation.partnerId === null || conversation.handledBy === 'ecomdy';
}

export function canAct(viewer: AdminViewer, conversation: Conversation): boolean {
  return canSee(viewer, conversation) && conversation.handledBy === viewer.side;
}

const WORK = { startHour: 9, endHour: 17, utcOffsetHours: 7 };
type ISODateLike = string | Date;

export function addBusinessHours(from: ISODateLike, hours: number): Date {
  const shift = WORK.utcOffsetHours * 3_600_000;
  let time = new Date(new Date(from).getTime() + shift);
  let left = hours * 60;
  const startOfWork = (date: Date) => {
    const result = new Date(date);
    result.setUTCHours(WORK.startHour, 0, 0, 0);
    return result;
  };
  const endOfWork = (date: Date) => {
    const result = new Date(date);
    result.setUTCHours(WORK.endHour, 0, 0, 0);
    return result;
  };
  const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;
  const nextMorning = (date: Date) => startOfWork(new Date(date.getTime() + 86_400_000));
  while (left > 0) {
    if (isWeekend(time) || time >= endOfWork(time)) {
      time = nextMorning(time);
      continue;
    }
    if (time < startOfWork(time)) time = startOfWork(time);
    const available = (endOfWork(time).getTime() - time.getTime()) / 60_000;
    const used = Math.min(available, left);
    time = new Date(time.getTime() + used * 60_000);
    left -= used;
  }
  return new Date(time.getTime() - shift);
}

export function replyDue(
  conversation: Conversation,
  targets: ReplyTimeTarget[],
  now: Date = new Date(),
): ReplyDue {
  if (conversation.status !== 'waiting_for_team') return { dueAt: null, overdue: false };
  const target = targets.find((entry) => entry.issueType === (conversation.issueType ?? 'general'));
  if (!target) return { dueAt: null, overdue: false };
  const lastCustomer =
    [...conversation.messages].reverse().find((message) => message.from === 'customer')?.sentAt ??
    conversation.createdAt;
  const escalatedAt =
    conversation.escalation?.state === 'escalated' ? conversation.escalation.at : null;
  const start = escalatedAt && escalatedAt > lastCustomer ? escalatedAt : lastCustomer;
  const due = addBusinessHours(start, target.businessHours);
  return { dueAt: due.toISOString(), overdue: due.getTime() < now.getTime() };
}
