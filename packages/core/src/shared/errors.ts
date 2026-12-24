import type { ErrorCode } from '@ecomdy/contracts';

/** Business errors carry a stable code from @ecomdy/contracts; the HTTP layer maps them to statuses. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
