'use client';

import { useState } from 'react';
import { Button } from '@ecomdy/ui';
import { submitArticleFeedback } from '../../lib/help-api';
import feedbackStyles from './article-feedback.module.css';
import { ThumbsDownIcon, ThumbsUpIcon } from './icons';

export function ArticleFeedback({ slug }: { slug: string }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function submit(helpful: boolean) {
    if (state === 'saving' || state === 'saved') return;
    setState('saving');
    try {
      await submitArticleFeedback(slug, helpful);
      setState('saved');
    } catch {
      setState('error');
    }
  }

  const note =
    state === 'saved'
      ? 'Thanks for your feedback.'
      : state === 'error'
        ? 'Feedback could not be sent. Please try again.'
        : state === 'saving'
          ? 'Sending feedback…'
          : 'Your feedback helps us improve this article.';

  return (
    <section className={feedbackStyles.feedback} aria-labelledby="feedback">
      <div className={feedbackStyles.feedbackText}>
        <h2 id="feedback" className={feedbackStyles.feedbackTitle}>
          Did this answer your question?
        </h2>
        <p className={feedbackStyles.feedbackSub} id="feedback-note" role="status">
          {note}
        </p>
      </div>
      <Button
        variant="secondary"
        disabled={state === 'saving' || state === 'saved'}
        aria-describedby="feedback-note"
        onClick={() => void submit(true)}
      >
        <ThumbsUpIcon size={16} /> Yes
      </Button>
      <Button
        variant="secondary"
        disabled={state === 'saving' || state === 'saved'}
        aria-describedby="feedback-note"
        onClick={() => void submit(false)}
      >
        <ThumbsDownIcon size={16} /> No
      </Button>
    </section>
  );
}
