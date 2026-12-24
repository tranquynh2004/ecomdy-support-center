import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@ecomdy/ui/tokens.css';
import '@ecomdy/ui/styles.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Support Center', template: '%s · Support Center' },
  description: 'Answers, guides and chat support.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
