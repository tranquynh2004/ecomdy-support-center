import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/layout/SiteShell';
import s from './not-found.module.css';

export const metadata: Metadata = { title: 'This page has moved' };

/** Something isn't there: never a dead end. Search and chat join this page in later slices. */
export default function NotFound() {
  return (
    <SiteShell>
      <div className={s.page}>
        <h1 className={s.h1}>This page has moved</h1>
        <p className={s.lead}>
          We couldn&apos;t find that page. Start from the Help home to find what you need.
        </p>
        <Link href="/help" className={s.link}>
          Go to Help home
        </Link>
      </div>
    </SiteShell>
  );
}
