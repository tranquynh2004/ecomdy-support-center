import type { ReactNode } from 'react';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import s from './Site.module.css';

/** Help center frame: skip link, top bar, page, footer. Used by /help and by the 404 page. */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className={s.site}>
      <a href="#main" className={s.skip}>
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className={s.main}>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
