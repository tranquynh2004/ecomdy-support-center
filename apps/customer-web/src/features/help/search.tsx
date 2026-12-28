'use client';

import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../lib/api-client';
import { searchArticles } from '../../lib/help-api';
import { ArticleList } from './article-list';
import { ArrowUpIcon, SearchIcon } from './icons';
import box from './search-box.module.css';
import matches from './search-matches.module.css';

const MIN_QUERY = 2;
const MAX_QUERY = 200;
const DEBOUNCE_MS = 300;

interface Outcome {
  key: string;
  results?: HelpArticleSummary[];
  hasMore?: boolean;
  error?: string;
}

function useSearch(query: string, limit: number, category?: string) {
  const q = query.trim();
  const active = q.length >= MIN_QUERY;
  const key = `${category ?? ''}:${q}`;
  const [outcome, setOutcome] = useState<Outcome>({ key: '' });

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchArticles(q, { category, limit, signal: controller.signal })
        .then((response) =>
          setOutcome({ key, results: response.data, hasMore: response.meta.hasMore }),
        )
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const limited = error instanceof ApiError && error.status === 429;
          setOutcome({
            key,
            error: limited
              ? 'Too many searches. Wait a minute and try again.'
              : "Couldn't search articles. Try again.",
          });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, q, key, category, limit]);

  return { q, active, outcome: active && outcome.key === key ? outcome : null };
}

interface SearchInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  compact?: boolean;
}

function SearchInput({ label, value, onChange, onSubmit, compact }: SearchInputProps) {
  const id = useId();
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <form
      role="search"
      className={[box.form, compact && box.compact].filter(Boolean).join(' ')}
      onSubmit={submit}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className={box.box}>
        <SearchIcon className={box.icon} size={compact ? 18 : 22} />
        <input
          id={id}
          className={box.input}
          type="search"
          autoComplete="off"
          maxLength={MAX_QUERY}
          placeholder={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="submit" className={box.ask} aria-label="Search">
          <ArrowUpIcon size={compact ? 16 : 20} />
        </button>
      </div>
    </form>
  );
}

export function HomeSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const { q, active, outcome } = useSearch(query, 5);

  return (
    <div>
      <SearchInput
        label="Search help articles"
        value={query}
        onChange={setQuery}
        onSubmit={() => {
          if (q.length >= MIN_QUERY) router.push(`/help/articles?q=${encodeURIComponent(q)}`);
        }}
      />
      {active && (
        <div className={matches.panel} aria-live="polite">
          {!outcome ? (
            <p className={matches.note}>Searching…</p>
          ) : outcome.error ? (
            <p className={matches.note}>{outcome.error}</p>
          ) : outcome.results!.length === 0 ? (
            <p className={matches.note}>No articles match “{q}”.</p>
          ) : (
            <ul className={matches.list}>
              {outcome.results!.map((article) => (
                <li key={article.id}>
                  <Link href={`/help/articles/${article.slug}`} className={matches.match}>
                    <span className={matches.title}>{article.title}</span>
                    <span className={matches.summary}>{article.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface SearchableListProps {
  articles: HelpArticleSummary[];
  label: string;
  category?: string;
  initialQuery?: string;
}

export function SearchableList({
  articles,
  label,
  category,
  initialQuery = '',
}: SearchableListProps) {
  const [query, setQuery] = useState(initialQuery);
  const { q, active, outcome } = useSearch(query, 100, category);

  function change(value: string) {
    setQuery(value);
    const url = new URL(window.location.href);
    if (value.trim()) url.searchParams.set('q', value);
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', url);
  }

  return (
    <>
      <SearchInput label={label} value={query} onChange={change} onSubmit={() => {}} compact />
      <div aria-live="polite">
        {!active ? (
          articles.length > 0 ? (
            <ArticleList articles={articles} />
          ) : (
            <p>No articles here yet.</p>
          )
        ) : !outcome ? (
          <p>Searching…</p>
        ) : outcome.error ? (
          <p>{outcome.error}</p>
        ) : outcome.results!.length === 0 ? (
          <p>No articles match “{q}”.</p>
        ) : (
          <>
            <p>
              {outcome.results!.length}
              {outcome.hasMore ? '+' : ''} results for “{q}”
            </p>
            <ArticleList articles={outcome.results!} />
          </>
        )}
      </div>
    </>
  );
}
