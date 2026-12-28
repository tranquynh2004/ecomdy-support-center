import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { ErrorBody, ErrorCode } from '@ecomdy/contracts';
import { DomainError } from '@ecomdy/core';
import type { Request, Response } from 'express';

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
};

const DOMAIN_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  SESSION_EXPIRED: 401,
  FORBIDDEN: 403,
  CSRF_REJECTED: 403,
  NOT_FOUND: 404,
  INVALID_STATE_TRANSITION: 409,
  CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  CHALLENGE_EXPIRED: 410,
  VALIDATION_FAILED: 422,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 502,
};

function bodyParserStatus(error: unknown): number | undefined {
  const { status, expose } = (error ?? {}) as { status?: unknown; expose?: unknown };
  return expose === true && typeof status === 'number' && status >= 400 && status < 500
    ? status
    : undefined;
}

/** Maps every error to the envelope in API_CONTRACTS.md section 4. Never leaks internals. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: string }>();
    const response = http.getResponse<Response>();
    const requestId = String(request.id ?? response.getHeader('X-Request-Id') ?? 'unknown');

    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Something went wrong.';
    let details: ErrorBody['error']['details'];

    if (exception instanceof DomainError) {
      code = exception.code;
      status = DOMAIN_STATUS[exception.code] ?? 400;
      message = exception.message;
      if (code === 'VALIDATION_FAILED' && Array.isArray(exception.details))
        details = exception.details as ErrorBody['error']['details'];
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = STATUS_TO_CODE[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');
      message = status >= 500 ? 'Something went wrong.' : exception.message;
    } else if (bodyParserStatus(exception)) {
      status = bodyParserStatus(exception)!;
      code = STATUS_TO_CODE[status] ?? 'BAD_REQUEST';
      message = 'Invalid request body.';
    } else {
      this.logger.error({ err: exception, requestId }, 'Unhandled exception');
    }

    response.status(status).json({ error: { code, message, requestId, details } });
  }
}
