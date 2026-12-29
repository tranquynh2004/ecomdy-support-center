import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import { SearchableList } from './search';
import s from './service-page.module.css';

interface ServicePageProps {
  title: string;
  description?: string;
  category?: string;
  articles: HelpArticleSummary[];
  initialQuery?: string;
}

export function ServicePage({
  title,
  description,
  category,
  articles,
  initialQuery,
}: ServicePageProps) {
  return (
    <div className={s.page}>
      <div className={s.main}>
        <nav aria-label="Breadcrumb">
          <ol className={s.crumbs}>
            <li>
              <Link href="/help">Help</Link>
            </li>
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
        <h1 className={s.h1}>{title}</h1>
        {description && <p className={s.desc}>{description}</p>}
        <SearchableList
          key={`${category ?? ''}:${initialQuery ?? ''}`}
          articles={articles}
          category={category}
          initialQuery={initialQuery}
          label={category ? `Search in ${title}` : 'Search help articles'}
        />
      </div>
      <aside className={s.side} aria-labelledby="cant-find">
        <div className={s.askHead}>
          <div>
            <h2 id="cant-find" className={s.askTitle}>
              Need more help?
            </h2>
            <p className={s.askSub}>Chat support is not available yet.</p>
          </div>
        </div>
        <button type="button" className={s.askButton} disabled aria-describedby="chat-unavailable">
          Chat support coming soon
        </button>
        <span id="chat-unavailable" className="sr-only">
          Chat support is not available yet.
        </span>
      </aside>
    </div>
  );
}
