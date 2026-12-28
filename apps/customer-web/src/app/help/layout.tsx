import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { env } from '../../lib/env';

export const metadata: Metadata = {
  title: {
    default: env.NEXT_PUBLIC_ASSISTANT_NAME,
    template: `%s · ${env.NEXT_PUBLIC_ASSISTANT_NAME}`,
  },
};

export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="site-header">
        <Link href="/help" className="site-name">
          {env.NEXT_PUBLIC_ASSISTANT_NAME}
        </Link>
        <nav aria-label="Main">
          <Link href="/help/articles">Help articles</Link>
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}
