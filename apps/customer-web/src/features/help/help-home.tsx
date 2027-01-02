'use client';

import type { HelpArticleSummary } from '@ecomdy/contracts';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { useChat } from '../chat/engine';
import { HeroChat } from '../chat/HeroChat';
import { HomeReady } from './HomeReady';
import { NewToEcomdy } from './HomeSections';
import { Reveal } from './Reveal';
import { VideoSection, WhyEcomdy } from './Promo';
import s from './help-home.module.css';
import { ChevronRightIcon } from './icons';

interface HelpHomeProps {
  articles: HelpArticleSummary[];
  popular: HelpArticleSummary[];
}

export function HelpHome({ articles, popular }: HelpHomeProps) {
  const { engine } = useChat();
  const faq = popular.slice(0, 6);
  const faqStyle: CSSProperties & { '--faq-rows': number } = {
    '--faq-rows': Math.max(1, Math.ceil(faq.length / 2)),
  };
  const heroBelow = (
    <section id="popular" aria-labelledby="popular-title" className={s.heroPopular}>
      <div className={s.heroPopularHead}>
        <h2 id="popular-title" className={s.heroPopularTitle}>
          FAQ
        </h2>
      </div>
      <ol className={s.heroQuestions} style={faqStyle}>
        {faq.map((article, index) => (
          <li key={article.id}>
            <Link href={`/help/articles/${article.slug}`} className={s.heroQuestion}>
              <span className={s.qNum} aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className={s.qText}>
                <span className={s.qTitle}>{article.title}</span>
                <span className={s.qMeta}>
                  {article.category.name}
                  {article.readMinutes ? ` · ${article.readMinutes} min read` : ''}
                </span>
              </span>
              <ChevronRightIcon size={18} className={s.qChevron} />
            </Link>
          </li>
        ))}
      </ol>
      <div className={s.faqMore}>
        <Link href="/help/articles" className={s.faqAll}>
          All articles <ChevronRightIcon size={16} />
        </Link>
      </div>
    </section>
  );

  return (
    <>
      <HomeReady />
      <div className={[s.hero, engine.items.length > 0 && s.heroChat].filter(Boolean).join(' ')}>
        <HeroChat intro="play" below={heroBelow} />
      </div>
      <div className={`${s.band} ${s.bandGrey}`}>
        <div className={s.bandInner}>
          <VideoSection />
        </div>
      </div>
      <WhyEcomdy />
      <div className={s.band}>
        <Reveal className={s.bandInner} stagger>
          <NewToEcomdy articles={articles} />
        </Reveal>
      </div>
    </>
  );
}
