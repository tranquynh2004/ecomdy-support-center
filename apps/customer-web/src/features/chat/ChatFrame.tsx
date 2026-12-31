'use client';

import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { ApiError } from '../../lib/api-client';
import { searchArticles } from '../../lib/help-api';
import { BotAvatar } from '../help/BotAvatar';
import { ArrowRightIcon, XIcon } from '../help/icons';
import { AskBox } from './AskBox';
import { MessageLog } from './ChatLog';
import { useChat } from './engine';
import s from './chat-panel.module.css';

interface ChatFrameProps {
  variant?: 'article' | 'compact';
  trigger?: 'ask-card';
}

type SearchState =
  | { status: 'idle' }
  | { status: 'success'; question: string; attempt: number; articles: HelpArticleSummary[] }
  | { status: 'error'; question: string; attempt: number; message: string };

const HELP_STATUS = 'Your messages are private to this support conversation.';

export function ChatFrame({ variant = 'compact', trigger }: ChatFrameProps) {
  const { engine } = useChat();
  const id = useId();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const showAskCard = trigger === 'ask-card';
  const currentSearch =
    search.status !== 'idle' && search.question === question && search.attempt === searchAttempt
      ? search
      : question
        ? { status: 'loading' as const }
        : { status: 'idle' as const };
  const chatStatus = engine.typing
    ? 'Sending your message…'
    : engine.step === 'answered'
      ? 'HiDY replied. Still need help? Choose an option below.'
      : engine.step === 'handed'
        ? "We're looking into it. Please check back here for a reply."
        : engine.step === 'solved'
          ? 'This conversation is resolved.'
          : engine.step === 'open'
            ? 'This chat is open. Send a message any time.'
            : 'Ask a question to get help.';

  useEffect(() => {
    if (!isChatOpen || !question) return;
    const controller = new AbortController();
    const attempt = searchAttempt;
    searchArticles(question, { limit: 5, signal: controller.signal })
      .then((response) =>
        setSearch({ status: 'success', question, attempt, articles: response.data }),
      )
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof ApiError && error.status === 429
            ? 'Too many searches. Wait a minute and try again.'
            : "Couldn't search help articles. Try again.";
        setSearch({ status: 'error', question, attempt, message });
      });
    return () => controller.abort();
  }, [isChatOpen, question, searchAttempt]);

  function ask(nextQuestion: string) {
    setQuestion(nextQuestion);
    setSearchAttempt((attempt) => attempt + 1);
    setIsChatOpen(true);
    engine.start({ question: nextQuestion });
  }

  function closeChat() {
    setIsChatOpen(false);
    setQuestion('');
    setSearch({ status: 'idle' });
  }

  return (
    <section
      className={[s.panel, isChatOpen && s.chatMode, showAskCard && !isChatOpen && s.askCard]
        .filter(Boolean)
        .join(' ')}
      data-variant={variant}
      aria-label={isChatOpen ? 'Help chat' : showAskCard ? 'Ask HiDY' : 'Ask a help question'}
    >
      {isChatOpen ? (
        <>
          <header className={s.topbar}>
            <h2 className={s.topTitle}>Chat</h2>
            <button
              type="button"
              className={s.close}
              onClick={closeChat}
              aria-label="Close chat"
              title="Close chat"
            >
              <XIcon size={18} />
            </button>
          </header>
          <div className={s.thread} aria-live="polite">
            {engine.items.length > 0 && <MessageLog engine={engine} />}
            <section className={s.results} aria-labelledby={`${id}-results`}>
              <h3 id={`${id}-results`} className={s.resultsTitle}>
                Help articles
              </h3>
              {currentSearch.status === 'loading' ? (
                <p className={s.resultNote} role="status">
                  Searching help articles...
                </p>
              ) : currentSearch.status === 'idle' ? (
                <p className={s.resultNote}>Ask a question to search help articles.</p>
              ) : currentSearch.status === 'error' ? (
                <div className={s.resultError} role="alert">
                  <p>{currentSearch.message}</p>
                  <button type="button" onClick={() => setSearchAttempt((attempt) => attempt + 1)}>
                    Try again
                  </button>
                </div>
              ) : currentSearch.status === 'success' && currentSearch.articles.length === 0 ? (
                <p className={s.resultNote}>No matching help articles.</p>
              ) : currentSearch.status === 'success' ? (
                <ul className={s.articleList}>
                  {currentSearch.articles.map((article) => (
                    <li key={article.id}>
                      <Link href={`/help/articles/${article.slug}`} className={s.articleLink}>
                        <span>{article.title}</span>
                        <ArrowRightIcon size={16} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          </div>
          <div className={s.composer}>
            <AskBox size="compact" onAsk={ask} />
            <p className={s.helpStatus} role="status">
              {chatStatus} {HELP_STATUS}
            </p>
          </div>
        </>
      ) : showAskCard ? (
        <>
          <div className={s.askHead}>
            <BotAvatar size={40} />
            <div>
              <h2 id={`${id}-cant-find`} className={s.askTitle}>
                Can&apos;t find it?
              </h2>
              <p className={s.askSub}>
                Ask a question here, or search our help articles.
              </p>
            </div>
          </div>
          <button type="button" className={s.askButton} onClick={() => setIsChatOpen(true)}>
            Ask HiDY
          </button>
        </>
      ) : (
        <div className={s.askComposer}>
          <AskBox size="compact" onAsk={ask} />
          <p className={s.helpStatus}>{HELP_STATUS}</p>
        </div>
      )}
    </section>
  );
}
