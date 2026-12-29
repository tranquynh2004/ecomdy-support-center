import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import { ChatFrame } from '../chat/ChatFrame';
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
          label={category ? `Search in ${title}` : 'Search articles…'}
        />
      </div>
      <aside className={s.side}>
        <ChatFrame variant="compact" trigger="ask-card" />
      </aside>
    </div>
  );
}
