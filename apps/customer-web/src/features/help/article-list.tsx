import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import s from './article-list.module.css';

export function ArticleList({ articles }: { articles: HelpArticleSummary[] }) {
  return (
    <ul className={s.list}>
      {articles.map((article) => (
        <li key={article.id}>
          <Link href={`/help/articles/${article.slug}`} className={s.row}>
            <span className={s.text}>
              <span className={s.title}>{article.title}</span>
              <span className={s.meta}>{article.category.name}</span>
            </span>
            <span className={s.chevron} aria-hidden="true">
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
