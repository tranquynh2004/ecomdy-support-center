import type { ReactNode } from 'react';

export type KellyMessageFrom = 'bot' | 'customer' | 'team';

export interface KellyChatMessageProps {
  from: KellyMessageFrom;
  sender?: string;
  sentAt?: string;
  children: ReactNode;
  extra?: ReactNode;
}

const defaultSender: Record<KellyMessageFrom, string> = {
  bot: 'Assistant',
  customer: 'You',
  team: 'Support team',
};

export function KellyChatLog({
  label = 'Conversation',
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div className="kelly-chat-log" role="log" aria-live="polite" aria-label={label}>
      {children}
    </div>
  );
}

export function KellyChatMessage({ from, sender, sentAt, children, extra }: KellyChatMessageProps) {
  return (
    <div className={`kelly-chat-message kelly-chat-message--${from}`}>
      <span className="kelly-chat-message__sender">{sender ?? defaultSender[from]}</span>
      <div className="kelly-chat-message__bubble">{children}</div>
      {extra && <div className="kelly-chat-message__extra">{extra}</div>}
      {sentAt && (
        <time className="kelly-chat-message__time" dateTime={sentAt}>
          {new Date(sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
      )}
    </div>
  );
}
