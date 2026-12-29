import Link from 'next/link';
import { HomeSearch } from './search';
import s from './not-found-page.module.css';

export function NotFoundPage({ what = 'page' }: { what?: string }) {
  return (
    <div className={s.page}>
      <h1 className={s.h1}>This {what} has moved</h1>
      <p className={s.lead}>Search for an article or return to the Help home.</p>
      <HomeSearch />
      <div className={s.links}>
        <Link href="/help">Go to Help home</Link>
      </div>
    </div>
  );
}
