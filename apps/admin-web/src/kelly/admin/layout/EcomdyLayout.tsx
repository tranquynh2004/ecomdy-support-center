'use client';

import { Navigate } from '@/kelly/router';
import { me } from '../lib/me';
import { inInbox, inTab, isEcomdyAppeal, isEscalatedToEcomdy } from '../lib/requests';
import { ECOMDY_HOME_PATH, ECOMDY_OVERVIEW_PATH, useSession } from '../lib/session';
import { Shell, type NavItem } from './Shell';

const B = ECOMDY_HOME_PATH;
const ecomdyMark = '/ecomdy-logo.png';
const under = (path: string) => (p: string) => p === path || p.startsWith(`${path}/`);

/** Ecomdy sidebar (sitemap v2). Every page is real; Chatbot knowledge and Settings reuse the partner pages. */
const nav: NavItem[] = [
  // Overview first: signing in lands here (the Inbox keeps its address).
  // "All requests" (the list its numbers open) belongs to it.
  {
    to: `${B}/overview`,
    label: 'Overview',
    icon: 'overview',
    match: (p) => under(`${B}/overview`)(p) || /\/requests\/?$/.test(p),
  },
  // Inbox stays active on request detail, which belongs to it. Count: your open ones (= the Mine tab; every request has an owner).
  {
    to: B,
    label: 'Inbox',
    icon: 'inbox',
    match: (p) =>
      p === B || p === `${B}/` || (p.startsWith(`${B}/requests/`) && p !== `${B}/requests/`),
    group: 'Work',
    count: { of: (r, c) => inInbox(me, c) && inTab(r, 'mine', me.agentId), words: 'open for you' },
  },
  // Count: escalated partner requests not solved yet (same as the Escalated page's open rows).
  {
    to: `${B}/escalated`,
    label: 'Escalated',
    icon: 'escalated',
    match: under(`${B}/escalated`),
    group: 'Work',
    count: { of: (_, c) => isEscalatedToEcomdy(c), words: 'open' },
  },
  // Count: appeals of Ecomdy's blocks still waiting for a decision (the Appeals page's "To decide" tab).
  {
    to: `${B}/appeals`,
    label: 'Appeals',
    icon: 'appeals',
    match: under(`${B}/appeals`),
    group: 'Work',
    count: { of: (_, c) => isEcomdyAppeal(c), words: 'to decide' },
  },
  {
    to: `${B}/common-issues`,
    label: 'Common issues',
    icon: 'commonIssues',
    match: under(`${B}/common-issues`),
    group: 'Improve',
  },
  {
    to: `${B}/library`,
    label: 'Chatbot knowledge',
    icon: 'library',
    match: under(`${B}/library`),
    group: 'Improve',
  },
  {
    to: `${B}/accounts`,
    label: 'Accounts',
    icon: 'accounts',
    match: under(`${B}/accounts`),
    group: 'Team',
    adminsOnly: true,
  },
  {
    to: `${B}/settings`,
    label: 'Settings',
    icon: 'settings',
    match: under(`${B}/settings`),
    pinned: true,
    adminsOnly: true,
  },
];

/**
 * Ecomdy staff layout: Ecomdy's own door, so it shows Ecomdy's logo.
 * Signed out users return to /login; successful sign-in lands on the Ecomdy Overview.
 */
export function EcomdyLayout({
  onSignOut,
  logoutPending,
  logoutError,
}: {
  onSignOut: () => void;
  logoutPending: boolean;
  logoutError: string;
}) {
  const session = useSession();
  if (!session) return <Navigate to="/login" replace />;
  return (
    <Shell
      key={session.agentId}
      session={session}
      base={B}
      logo={{
        label: 'Ecomdy logo',
        alt: 'Ecomdy logo',
        brand: { mark: ecomdyMark, name: 'Ecomdy', to: ECOMDY_OVERVIEW_PATH },
      }}
      nav={nav}
      roleLabel={session.role === 'admin' ? 'Ecomdy admin' : 'Ecomdy agent'}
      onSignOut={onSignOut}
      logoutPending={logoutPending}
      logoutError={logoutError}
    />
  );
}
