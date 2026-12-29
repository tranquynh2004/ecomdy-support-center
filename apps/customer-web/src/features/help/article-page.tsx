import type { HelpArticleDetail, HelpCategory } from '@ecomdy/contracts';
import { Button } from '@ecomdy/ui';
import Link from 'next/link';
import { ChatFrame } from '../chat/ChatFrame';
import feedbackStyles from './article-feedback.module.css';
import s from './article-page.module.css';
import { ArrowRightIcon, SparklesIcon, ThumbsDownIcon, ThumbsUpIcon, TopicIcon } from './icons';
import { headingsOf, Markdown, readMinutes } from './markdown';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

function Feedback() {
  return (
    <section className={feedbackStyles.feedback} aria-labelledby="feedback">
      <div className={feedbackStyles.feedbackText}>
        <h2 id="feedback" className={feedbackStyles.feedbackTitle}>
          Did this answer your question?
        </h2>
        <p className={feedbackStyles.feedbackSub} id="feedback-note">
          Feedback isn’t available yet.
        </p>
      </div>
      <Button variant="secondary" disabled aria-describedby="feedback-note">
        <ThumbsUpIcon size={16} /> Yes
      </Button>
      <Button variant="secondary" disabled aria-describedby="feedback-note">
        <ThumbsDownIcon size={16} /> No
      </Button>
    </section>
  );
}

export function ArticlePage({
  article,
  categories,
}: {
  article: HelpArticleDetail;
  categories: HelpCategory[];
}) {
  const sections = [{ id: 'short-answer', label: 'Short answer' }, ...headingsOf(article.body)];
  const parent = `/help/services/${article.category.slug}`;

  return (
    <div className={s.page}>
      <article className={s.main}>
        <header className={s.head}>
          <nav aria-label="Breadcrumb">
            <ol className={s.crumbs}>
              <li>
                <Link href="/help">Help</Link>
              </li>
              <li>
                <Link href={parent}>{article.category.name}</Link>
              </li>
              <li aria-current="page">{article.title}</li>
            </ol>
            <Link href={parent} className={s.back}>
              ‹ {article.category.name}
            </Link>
          </nav>
          <h1 className={s.h1}>{article.title}</h1>
          <p className={s.meta}>
            <span>
              Updated <time dateTime={article.updatedAt}>{formatDate(article.updatedAt)}</time>
            </span>
            <span>{readMinutes(article.body)} min read</span>
          </p>
        </header>
        <section id="short-answer" className={s.short} aria-label="Short answer">
          <p className={s.shortLabel}>
            <SparklesIcon size={14} /> Short answer
          </p>
          <p className={s.shortText}>{article.summary}</p>
        </section>
        <div className={s.prose}>
          <Markdown text={article.body} />
        </div>
        {article.related.length > 0 && (
          <nav className={s.related} aria-labelledby="related">
            <h2 id="related" className={s.relatedTitle}>
              Related articles
            </h2>
            <ul className={s.relatedList}>
              {article.related.map((related) => (
                <li key={related.id}>
                  <Link href={`/help/articles/${related.slug}`} className={s.relatedLink}>
                    <span className={s.relatedName}>{related.title}</span>
                    <span className={s.relatedSummary}>{related.summary}</span>
                    <span className={s.relatedMore}>
                      Read <ArrowRightIcon size={14} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <Feedback />
        <div className={s.mobileAsk}>
          <ChatFrame variant="article" trigger="ask-card" />
        </div>
      </article>
      <aside className={s.side} aria-label="More on this article">
        <nav aria-labelledby="toc-title">
          <p id="toc-title" className={s.sideLabel}>
            On this page
          </p>
          <ol className={s.tocList}>
            {sections.map((section, index) => (
              <li key={`${section.id}-${index}`}>
                <a href={`#${section.id}`} className={s.tocLink}>
                  {section.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <ChatFrame variant="article" trigger="ask-card" />
        <nav aria-labelledby="topics-side">
          <p id="topics-side" className={s.sideLabel}>
            Help topics
          </p>
          <ul className={s.topicList}>
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/help/services/${category.slug}`}
                  className={s.topicLink}
                  aria-current={category.slug === article.category.slug ? 'true' : undefined}
                >
                  <span className={s.topicIcon} aria-hidden="true">
                    <TopicIcon slug={category.slug} size={16} />
                  </span>
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </div>
  );
}
