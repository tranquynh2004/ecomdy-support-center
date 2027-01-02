'use client';

import { useLocation } from '@/kelly/router';
import { Accounts } from './pages/Accounts';
import { Appeals } from './pages/Appeals';
import { CommonIssues } from './pages/CommonIssues';
import { Escalated } from './pages/Escalated';
import { Inbox } from './pages/Inbox';
import { Library } from './pages/Library';
import { Overview } from './pages/Overview';
import { Placeholder } from './pages/Placeholder';
import { RequestDetailRoute } from './pages/RequestDetail';
import { Settings } from './pages/Settings';

export function AdminRoutes() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '') || '/ecomdy';
  if (path === '/ecomdy' || path === '/ecomdy/') return <Inbox key="inbox" />;
  if (path === '/ecomdy/requests') return <Inbox key="all" combined />;
  if (path === '/ecomdy/overview') return <Overview />;
  if (path === '/ecomdy/escalated') return <Escalated />;
  if (path === '/ecomdy/appeals') return <Appeals />;
  if (path === '/ecomdy/common-issues') return <CommonIssues />;
  if (path === '/ecomdy/library') return <Library />;
  if (path === '/ecomdy/accounts') return <Accounts />;
  if (path === '/ecomdy/settings') return <Settings />;
  if (/^\/ecomdy\/(?:requests|escalated|appeals)\/[^/]+$/.test(path)) {
    return <RequestDetailRoute />;
  }
  return (
    <Placeholder title="Page not found" note="This page doesn't exist. Use the menu on the left." />
  );
}
