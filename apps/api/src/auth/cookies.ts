import type { ApiEnv } from '../config/env';

const SESSION_COOKIE_SUFFIX = 'ecomdy_session';

export function sessionCookieName(env: Pick<ApiEnv, 'COOKIE_PREFIX'>): string {
  return `${env.COOKIE_PREFIX ?? ''}${SESSION_COOKIE_SUFFIX}`;
}

export function readSessionToken(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader) return null;
  for (const pair of cookieHeader.split(';')) {
    const separator = pair.indexOf('=');
    if (separator < 0 || pair.slice(0, separator).trim() !== cookieName) continue;
    const token = pair.slice(separator + 1).trim();
    return /^[a-f0-9]{64}$/.test(token) ? token : null;
  }
  return null;
}

export function sessionCookie(
  env: Pick<ApiEnv, 'COOKIE_PREFIX' | 'COOKIE_SECURE'>,
  value: string,
): string {
  const attributes = [
    `${sessionCookieName(env)}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${12 * 60 * 60}`,
  ];
  if (env.COOKIE_SECURE) attributes.push('Secure');
  return attributes.join('; ');
}

export function clearSessionCookie(env: Pick<ApiEnv, 'COOKIE_PREFIX' | 'COOKIE_SECURE'>): string {
  const attributes = [
    `${sessionCookieName(env)}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (env.COOKIE_SECURE) attributes.push('Secure');
  return attributes.join('; ');
}
