import type { HelpArticleSummary, HelpCategory } from '@ecomdy/contracts';
import Link from 'next/link';
import { HomeReady } from './HomeReady';
import { Reveal } from './Reveal';
import { VideoSection, WhyEcomdy } from './Promo';
import chat from './chat-attachment.module.css';
import s from './help-home.module.css';
import sections from './home-sections.module.css';
import { ArrowRightIcon, ChevronRightIcon, ClockIcon, SparklesIcon, TopicIcon } from './icons';
import { HomeSearch } from './search';
import bento from './topic-bento.module.css';

const articlesLabel = (count: number) => `${count} ${count === 1 ? 'article' : 'articles'}`;

function ServiceArt() {
  return (
    <span className={sections.art} aria-hidden="true">
      <span className={sections.artPanel}>
        <span className={sections.artBubbleMe}>I’m new to TikTok ads. Where do I start?</span>
        <span className={sections.artBubbleBot}>
          <SparklesIcon size={14} /> Here’s the guide that helps you pick a service.
        </span>
      </span>
    </span>
  );
}
function EcomdyArt() {
  return (
    <span className={sections.art} aria-hidden="true">
      <span className={sections.artPanel}>
        <span className={sections.artRow}>
          <span className={sections.artLogo}>B</span>
          <span className={sections.artRowText}>
            <strong>Brightway Ads</strong>
            <small>TikTok ad account</small>
          </span>
          <span className={sections.artActive}>Active</span>
        </span>
        <span className={sections.artRow}>
          <span className={sections.artLogo}>$</span>
          <span className={sections.artRowText}>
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
    <span className={sections.art} aria-hidden="true">
      <span className={sections.artPanel}>
        <span className={sections.artDocTitle}>Pricing</span>
        <span className={sections.artShort}>Short answer</span>
        <span className={sections.artLine} style={{ width: '92%' }} />
        <span className={sections.artLine} style={{ width: '78%' }} />
        <span className={sections.artLine} style={{ width: '64%' }} />
      </span>
    </span>
  );
}
function GuideArt({ slug }: { slug: string }) {
  if (slug === 'which-service-fits-me') return <ServiceArt />;
  if (slug === 'pricing') return <PricingArt />;
  return <EcomdyArt />;
}

function TopUpPreview() {
  return (
    <span className={bento.preview} aria-hidden="true">
      <span className={bento.previewTop}>
        <span>
          <span className={bento.previewTitle}>Example top-up · USDT</span>
          <span className={bento.previewMeta}>$500.00 · sent today at 9:12</span>
        </span>
        <span className={bento.pending}>Pending</span>
      </span>
      <span className={bento.progress}>
        <span className={bento.progressFill} />
      </span>
      <span className={bento.previewHint}>
        <ClockIcon size={16} /> Being checked: transaction ID and receipt received
      </span>
    </span>
  );
}

function TopicBento({
  topics,
  popular,
}: {
  topics: HelpCategory[];
  popular: HelpArticleSummary[];
}) {
  const featured = topics.find((topic) => topic.slug === popular[0]?.category.slug) ?? topics[0];
  const mostRead = popular.find((article) => article.category.slug === featured?.slug);

  return (
    <ul className={bento.bento}>
      {featured && (
        <li className={bento.featureCell}>
          <Link href={`/help/services/${featured.slug}`} className={bento.feature}>
            <span className={bento.featureHead}>
              <span className={bento.featureIcon}>
                <TopicIcon slug={featured.slug} size={24} />
              </span>
              <span className={bento.mostAsked}>Most asked</span>
            </span>
            <span className={bento.featureTitle}>{featured.name}</span>
            <span className={bento.featureDesc}>{featured.description}</span>
            {featured.slug === 'top-up-and-payments' && <TopUpPreview />}
            <span className={bento.featureFoot}>
              <span className={bento.count}>{articlesLabel(featured.articleCount)}</span>
              {mostRead && <span className={bento.mostRead}> · Most read: {mostRead.title}</span>}
            </span>
          </Link>
        </li>
      )}
      {topics
        .filter((topic) => topic !== featured)
        .map((topic) => (
          <li key={topic.id}>
            <Link href={`/help/services/${topic.slug}`} className={bento.tile}>
              <span className={bento.tileIcon}>
                <TopicIcon slug={topic.slug} size={22} />
              </span>
              <span className={bento.tileTitle}>{topic.name}</span>
              <span className={bento.tileDesc}>{topic.description}</span>
              <span className={bento.count}>{articlesLabel(topic.articleCount)}</span>
            </Link>
          </li>
        ))}
      <li>
        <Link href="/help/articles" className={bento.tile}>
          <span className={bento.tileIcon}>
            <SparklesIcon size={22} />
          </span>
          <span className={bento.tileTitle}>Can’t see your topic?</span>
          <span className={bento.tileDesc}>Browse and search every help article.</span>
        </Link>
      </li>
    </ul>
  );
}

function NewToEcomdy({
  category,
  articles,
}: {
  category: HelpCategory;
  articles: HelpArticleSummary[];
}) {
  return (
    <section aria-labelledby="new-here" className={sections.newSection}>
      <div className={sections.newHead}>
        <p className={sections.eyebrow}>New customers</p>
        <h2 id="new-here" className={sections.newTitle}>
          Just getting <span className={sections.red}>started?</span>
        </h2>
        <p className={sections.newText}>{category.description}</p>
        <Link
          href={`/help/services/${category.slug}`}
          className={`${sections.allLink} ${sections.newAll}`}
        >
          All guides for new customers <ArrowRightIcon size={16} />
        </Link>
      </div>
      <ul className={`${sections.newCards} ${sections.cardsIn}`}>
        {articles.map((article, index) => (
          <li key={article.id}>
            <Link
              href={`/help/articles/${article.slug}`}
              className={`${sections.newCard} ${sections[`tint${index % 3}`]}`}
            >
              <span className={sections.newCardTitle}>{article.title}</span>
              <span className={sections.newCardText}>{article.summary}</span>
              <GuideArt slug={article.slug} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface HelpHomeProps {
  categories: HelpCategory[];
  articles: HelpArticleSummary[];
  popular: HelpArticleSummary[];
}

export function HelpHome({ categories, articles, popular }: HelpHomeProps) {
  const faq = popular.slice(0, 6);
  const newCustomer = categories.find((category) => category.group === 'new_customer');
  const newArticles = articles.filter((article) => article.category.slug === newCustomer?.slug);

  return (
    <>
      <HomeReady />
      <div className={s.hero}>
        <div className={s.heroInner}>
          <h1 className={s.heroTitle}>How can we help?</h1>
          <HomeSearch />
          <div className={chat.attachment}>
            <p>Need more help?</p>
            <button type="button" disabled>
              Chat support coming soon
            </button>
            <Link href="/help/articles">Browse help articles</Link>
          </div>
          {faq.length > 0 && (
            <section aria-labelledby="popular" className={s.heroPopular}>
              <div className={s.heroPopularHead}>
                <h2 id="popular" className={s.heroPopularTitle}>
                  FAQ
                </h2>
              </div>
              <ol
                className={s.heroQuestions}
                style={{ gridTemplateRows: `repeat(${Math.ceil(faq.length / 2)}, auto)` }}
              >
                {faq.map((article, index) => (
                  <li key={article.id}>
                    <Link href={`/help/articles/${article.slug}`} className={s.heroQuestion}>
                      <span className={s.qNum} aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className={s.qText}>
                        <span className={s.qTitle}>{article.title}</span>
                        <span className={s.qMeta}>{article.category.name}</span>
                      </span>
                      <ChevronRightIcon size={18} className={s.qChevron} />
                    </Link>
                  </li>
                ))}
              </ol>
              <div className={s.faqMore}>
                <span>The {faq.length} most-read questions</span>
                <Link href="/help/articles" className={s.faqAll}>
                  All {articles.length} articles <ChevronRightIcon size={16} />
                </Link>
              </div>
            </section>
          )}
        </div>
      </div>
      <div className={`${s.band} ${s.bandGrey}`}>
        <section aria-labelledby="topics" className={s.bandInner}>
          <h2 id="topics">Browse by topic</h2>
          <TopicBento
            topics={categories.filter((category) => category.group === 'help')}
            popular={popular}
          />
        </section>
      </div>
      <div className={`${s.band} ${s.bandGrey}`}>
        <div className={s.bandInner}>
          <VideoSection />
        </div>
      </div>
      <WhyEcomdy />
      {newCustomer && newArticles.length > 0 && (
        <div className={s.band}>
          <Reveal className={s.bandInner} stagger>
            <NewToEcomdy category={newCustomer} articles={newArticles} />
          </Reveal>
        </div>
      )}
    </>
  );
}
