import type { Metadata } from 'next';
import { SITE_NAME } from '@/brand';
import { DataPending, Skeleton } from '@/components/States';
import s from './HelpHome.module.css';

// The browser tab shows just the site name on the home page.
export const metadata: Metadata = { title: { absolute: SITE_NAME } };

/**
 * Help home, slice U1: the page frame. The FAQ and "New to Ecomdy" blocks get their articles from the
 * API in U2/U3. The chat, the how-it-works video and the "Why Ecomdy" band arrive in later slices.
 */
export default function HelpHomePage() {
  return (
    <>
      <div className={s.hero}>
        <div className={s.heroInner}>
          <h1 className={s.title}>
            Hello, how can we <span className={s.accent}>help today?</span>
          </h1>

          <section aria-labelledby="popular" className={s.heroPopular}>
            <div className={s.heroPopularHead}>
              <h2 id="popular" className={s.heroPopularTitle}>
                FAQ
              </h2>
            </div>
            <Skeleton lines={4} block={52} columns={2} />
            <DataPending />
          </section>
        </div>
      </div>

      <div className={s.band}>
        <div className={s.bandInner}>
          <section aria-labelledby="new-here" className={s.newHere}>
            <p className={s.eyebrow}>New customers</p>
            <h2 id="new-here" className={s.newTitle}>
              Just getting <span className={s.red}>started?</span>
            </h2>
            <Skeleton lines={3} block={96} columns={3} />
            <DataPending />
          </section>
        </div>
      </div>
    </>
  );
}
