import { useEffect } from 'react';

/** Pages by the last part of their address. The bare Ecomdy address ("/ecomdy") is its Inbox. */
const NAMES: Record<string, string> = {
  ecomdy: 'Inbox',
  inbox: 'Inbox',
  overview: 'Overview',
  requests: 'All requests',
  escalated: 'Escalated',
  appeals: 'Appeals',
  'common-issues': 'Common issues',
  library: 'Chatbot knowledge',
  settings: 'Settings',
};

/** "/ecomdy" → "Inbox", "/ecomdy/requests/c-29" → "Request #c-29". */
export function pageName(pathname: string): string {
  const parts = pathname.split('/').filter(Boolean).slice(1);
  const rest = parts[0] === 'ecomdy' && parts.length > 1 ? parts.slice(1) : parts;
  if (rest.length === 2 && ['requests', 'escalated', 'appeals'].includes(rest[0]))
    return `Request #${rest[1]}`;
  return (rest.length === 1 && NAMES[rest[0]]) || 'Page not found';
}

/** The browser tab: "Inbox · Support Center". No company name in it: partners see it too (white label). */
export function usePageTitle(name: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${name} · Support Center`;
    return () => {
      document.title = previous;
    };
  }, [name]);
}
