import { errorBodySchema } from '@ecomdy/contracts';
import type { z } from 'zod';
import { env } from './env';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  json?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  revalidate?: number;
}

function baseUrl(): string {
  const base = env.NEXT_PUBLIC_API_BASE_URL;
  // Server-side rendering cannot use a relative URL; Preview supplies the proxy target.
  if (typeof window !== 'undefined' || !base.startsWith('/')) return base.replace(/\/$/, '');
  const target = process.env.API_PROXY_TARGET?.replace(/\/$/, '');
  if (!target) throw new Error('Set API_PROXY_TARGET or an absolute NEXT_PUBLIC_API_BASE_URL.');
  return `${target}${base.replace(/\/$/, '')}`;
}

/**
 * The only way this app talks to the API. Cookies are sent (credentials: "include") and every response is
 * parsed with its Zod schema: a parse failure is a contract violation and is thrown, never swallowed.
 */
export async function apiFetch<S extends z.ZodType>(
  path: string,
  schema: S,
  request: ApiRequest = {},
): Promise<z.infer<S>> {
  const method = request.method ?? 'GET';
  const headers = new Headers();
  if (request.json !== undefined) headers.set('Content-Type', 'application/json');
  if (method !== 'GET') headers.set('X-Requested-With', 'ecomdy');
  if (request.idempotencyKey) headers.set('Idempotency-Key', request.idempotencyKey);

  const init: RequestInit & { next?: { revalidate: number } } = {
    method,
    headers,
    body: request.json === undefined ? undefined : JSON.stringify(request.json),
    signal: request.signal,
    ...(request.revalidate === undefined
      ? { credentials: 'include', cache: 'no-store' }
      : { credentials: 'omit', next: { revalidate: request.revalidate } }),
  };
  const response = await fetch(`${baseUrl()}${path}`, init);

  const payload: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorBodySchema.safeParse(payload);
    const retryAfterHeader = response.headers.get('Retry-After');
    const retryAfterSeconds =
      retryAfterHeader && Number.isFinite(Number(retryAfterHeader))
        ? Number(retryAfterHeader)
        : null;
    throw parsed.success
      ? new ApiError(
          response.status,
          parsed.data.error.code,
          parsed.data.error.message,
          parsed.data.error.requestId,
          retryAfterSeconds,
        )
      : new ApiError(
          response.status,
          'UNKNOWN',
          `Request failed with status ${response.status}`,
          undefined,
          retryAfterSeconds,
        );
  }
  return schema.parse(payload);
}
