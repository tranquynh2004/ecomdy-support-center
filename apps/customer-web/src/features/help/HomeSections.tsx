import { useEffect, useRef, useState } from 'react';
import type { HelpArticleSummary } from '@ecomdy/contracts';
import Link from 'next/link';
import { ArrowRightIcon, SparklesIcon } from './icons';
import { NEW_CUSTOMER_CONTENT } from './new-customer-content';
import s from './home-sections.module.css';

/* ------------------------------------------------------------------------------------------------
 * 3. New to Ecomdy: centred heading, then the guides as three illustrated cards.
 * ---------------------------------------------------------------------------------------------- */
/** Shows the word "Ecomdy" in brand red inside a title (small brand accent, New to Ecomdy section only). */
function RedBrand({ text }: { text: string }) {
  return (
    <>
      {text.split(/(Ecomdy)/).map((part, i) =>
        part === 'Ecomdy' ? (
          <span key={i} className={s.red}>
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

/* Small illustrations at the bottom of each guide card (sample content, decorative, hidden from screen readers).
   Each shows the kind of help the guide gives, using only things the product really does. */
function ServiceArt() {
  return (
    <span className={s.art} aria-hidden="true">
      <span className={s.artPanel}>
        <span className={s.artBubbleMe}>I&apos;m new to TikTok ads. Where do I start?</span>
        <span className={s.artBubbleBot}>
          <SparklesIcon size={14} /> Here&apos;s the guide that helps you pick a service.
        </span>
      </span>
    </span>
  );
}
function EcomdyArt() {
  return (
    <span className={s.art} aria-hidden="true">
      <span className={s.artPanel}>
        <span className={s.artRow}>
          <span className={s.artLogo}>B</span>
          <span className={s.artRowText}>
            <strong>Brightway Ads</strong>
            <small>TikTok ad account</small>
          </span>
          <span className={s.artActive}>Active</span>
        </span>
        <span className={s.artRow}>
          <span className={s.artLogo}>$</span>
          <span className={s.artRowText}>
            <strong>Top-up arrived</strong>
            <small>USDT · today</small>
          </span>
        </span>
      </span>
    </span>
  );
}
function PricingArt() {
  return (
    <span className={s.art} aria-hidden="true">
      <span className={s.artPanel}>
        <span className={s.artDocTitle}>Pricing</span>
        <span className={s.artShort}>Short answer</span>
        <span className={s.artLine} style={{ width: '92%' }} />
        <span className={s.artLine} style={{ width: '78%' }} />
        <span className={s.artLine} style={{ width: '64%' }} />
      </span>
    </span>
  );
}
function GuideArt({ slug }: { slug: string }) {
  if (slug === 'which-service-fits-me') return <ServiceArt />;
  if (slug === 'pricing') return <PricingArt />;
  return <EcomdyArt />;
}

/**
 * New to Ecomdy (pre-sales), straight on the page (no frame): centred eyebrow, headline and text, then the guides
 * as three tinted cards (title + one line at the top, a small illustration at the bottom; each card is one link),
 * "All guides" sits under the heading. (The email strip "Not sure where to start?" was removed, user 2026-12-11.)
 */
export function NewToEcomdy({ articles }: { articles: HelpArticleSummary[] }) {
  // Cards pop in (slowly, one after another) once a third of the row is on screen; they reset when the row is
  // completely off screen, so it plays again next time. Reduced motion: shown straight away (see the CSS).
  const cards = useRef<HTMLUListElement>(null);
  const [cardsIn, setCardsIn] = useState(false);
  useEffect(() => {
    const el = cards.current;
    if (!el) return;
    const show = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setCardsIn(true);
      },
      { threshold: 0.33 },
    );
    const hide = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) setCardsIn(false);
    });
    show.observe(el);
    hide.observe(el);
    return () => {
      show.disconnect();
      hide.disconnect();
    };
  }, []);
  return (
    <section id="new-here" aria-labelledby="new-here-title" className={s.newSection}>
      <div className={s.newHead}>
        <p className={s.eyebrow}>New customers</p>
        <h2 id="new-here-title" className={s.newTitle}>
          Just getting <span className={s.red}>started?</span>
        </h2>
        <p className={s.newText}>{NEW_CUSTOMER_CONTENT.description}</p>
        <Link href="/help/services/new-to-ecomdy" className={`${s.allLink} ${s.newAll}`}>
          All guides for new customers <ArrowRightIcon size={16} />
        </Link>
      </div>
      <ul ref={cards} className={[s.newCards, cardsIn && s.cardsIn].filter(Boolean).join(' ')}>
        {NEW_CUSTOMER_CONTENT.articles.map((guide, i) => {
          const article = articles.find((item) => item.slug === guide.slug);
          return (
            <li key={guide.slug}>
              <Link
                href={article ? `/help/articles/${article.slug}` : '/help/articles'}
                className={`${s.newCard} ${s[`tint${i % 3}`]}`}
              >
                <span className={s.newCardTitle}>
                  <RedBrand text={guide.title} />
                </span>
                <span className={s.newCardText}>{guide.summary}</span>
                <GuideArt slug={guide.slug} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
