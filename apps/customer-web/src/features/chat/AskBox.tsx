'use client';

import { useId, useState, type FormEvent } from 'react';
import { ArrowUpIcon, ChatIcon } from '../help/icons';
import s from './ask-box.module.css';

interface AskBoxProps {
  size?: 'default' | 'compact';
  onAsk: (question: string) => void;
}

export function AskBox({ size = 'default', onAsk }: AskBoxProps) {
  const id = useId();
  const compact = size === 'compact';
  const [value, setValue] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const question = value.trim();
    if (!question) return;
    onAsk(question);
    setValue('');
  }

  return (
    <form className={[s.form, compact && s.compact].filter(Boolean).join(' ')} onSubmit={submit}>
      <label htmlFor={`${id}-message`} className="sr-only">
        Ask a help question
      </label>
      <div className={s.box}>
        <ChatIcon className={s.icon} size={compact ? 18 : 22} />
        <textarea
          id={`${id}-message`}
          className={s.input}
          rows={1}
          minLength={2}
          maxLength={200}
          enterKeyHint="send"
          autoComplete="off"
          placeholder="Type your question..."
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          className={s.ask}
          disabled={!value.trim()}
          aria-label="Ask"
          title="Ask"
        >
          <ArrowUpIcon size={compact ? 16 : 20} />
        </button>
      </div>
    </form>
  );
}
