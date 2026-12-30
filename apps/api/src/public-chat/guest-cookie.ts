import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

export const CUSTOMER_CHAT_COOKIE = '__Host-ecomdy_chat';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function readCustomerChatToken(request: Request): string | null {
  const raw = request.headers.cookie;
  if (!raw) return null;
  const matches = raw
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${CUSTOMER_CHAT_COOKIE}=`));
  if (matches.length !== 1) return null;
  const token = matches[0]?.slice(CUSTOMER_CHAT_COOKIE.length + 1);
  return token && TOKEN_PATTERN.test(token) ? token : null;
}

export function ensureCustomerChatToken(request: Request, response: Response): string {
  const existing = readCustomerChatToken(request);
  if (existing) return existing;
  const token = randomBytes(32).toString('base64url');
  response.cookie(CUSTOMER_CHAT_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  return token;
}

export function customerTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
