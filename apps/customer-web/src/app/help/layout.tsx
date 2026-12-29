import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { env } from '../../lib/env';
import { KellySiteLayout } from '../../components/layout/KellySiteLayout';

export const metadata: Metadata = {
  title: {
    default: env.NEXT_PUBLIC_ASSISTANT_NAME,
    template: `%s · ${env.NEXT_PUBLIC_ASSISTANT_NAME}`,
  },
};

export default function HelpLayout({ children }: { children: ReactNode }) {
  return <KellySiteLayout>{children}</KellySiteLayout>;
}
