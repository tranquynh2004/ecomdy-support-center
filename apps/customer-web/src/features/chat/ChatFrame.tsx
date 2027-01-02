'use client';

import Link from 'next/link';
import { ASSISTANT_NAME } from '../../brand';
import { BotAvatar } from '../help/BotAvatar';
import s from './chat-panel.module.css';

export function ChatFrame({ variant = 'compact' }: { variant?: 'article' | 'compact' }) {
  return (
    <section
      className={`${s.panel} ${s.askCard}`}
      data-variant={variant}
      aria-label={`Ask ${ASSISTANT_NAME}`}
    >
      <div className={s.askHead}>
        <BotAvatar size={40} />
        <div>
          <h2 className={s.askTitle}>Can&apos;t find it?</h2>
          <p className={s.askSub}>Ask a question here, or search our help articles.</p>
        </div>
      </div>
      <Link href="/help#chat" className={s.askButton}>
        Ask {ASSISTANT_NAME}
      </Link>
    </section>
  );
}
