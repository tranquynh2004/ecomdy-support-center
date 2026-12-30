import {
  applyDecorators,
  type CallHandler,
  type CanActivate,
  type DynamicModule,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
  Module,
  type ModuleMetadata,
  type NestInterceptor,
  type PipeTransform,
  SetMetadata,
} from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import type { AgentRole } from '@ecomdy/contracts';
import { DomainError, type Principal } from '@ecomdy/core';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { catchError, from, mergeMap, type Observable, of, throwError } from 'rxjs';
import type { z } from 'zod';
import { SECURITY_STORE } from '../bootstrap/tokens';

export type RouteGroup = 'ops' | 'public' | 'staff' | 'webhook' | 'auth';

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

export interface SecurityOptions {
  corsAllowlist: { matches(origin: string | undefined): boolean };
  rateLimits?: Partial<Record<RouteGroup, RateLimitRule | false>>;
  resolvePrincipal?: (request: Request) => Promise<Principal | null>;
}

export type IdempotencyState =
  | { state: 'new' }
  | { state: 'in_progress' }
  | { state: 'conflict' }
  | { state: 'done'; response: string };

export interface SecurityStore {
  hit(
    bucket: string,
    clientHash: string,
    windowSeconds: number,
  ): Promise<{ count: number; retryAfterSeconds: number }>;
  begin(scope: string, key: string, print: string, ttlSeconds: number): Promise<IdempotencyState>;
  complete(
    scope: string,
    key: string,
    print: string,
    response: string,
    ttlSeconds: number,
  ): Promise<void>;
  abandon(scope: string, key: string): Promise<void>;
}

export const SECURITY_OPTIONS = Symbol('SECURITY_OPTIONS');

const fingerprint = (value: string) => createHash('sha256').update(value).digest('hex');

const ROUTE_GROUP = 'ecomdy:route-group';
const RATE_LIMIT = 'ecomdy:rate-limit';
const IDEMPOTENCY_REQUIRED = 'ecomdy:idempotency-required';
const STAFF_ROLES = 'ecomdy:staff-roles';
const AUTHENTICATED = 'ecomdy:authenticated';

export const OpsRoute = () => SetMetadata(ROUTE_GROUP, 'ops');
export const PublicRoute = () => SetMetadata(ROUTE_GROUP, 'public');
export const WebhookRoute = () => SetMetadata(ROUTE_GROUP, 'webhook');
export const AuthRoute = () => SetMetadata(ROUTE_GROUP, 'auth');
export const AuthenticatedAuthRoute = () =>
  applyDecorators(AuthRoute(), SetMetadata(AUTHENTICATED, true));
export const StaffRoute = (...roles: AgentRole[]) =>
  applyDecorators(SetMetadata(ROUTE_GROUP, 'staff'), SetMetadata(STAFF_ROLES, roles));
export const RateLimit = (rule: RateLimitRule | false) => SetMetadata(RATE_LIMIT, rule);
export const RequireIdempotencyKey = () => SetMetadata(IDEMPOTENCY_REQUIRED, true);

const DEFAULT_RATE_LIMITS: Record<RouteGroup, RateLimitRule | false> = {
  ops: false,
  public: { limit: 120, windowSeconds: 60 },
  staff: { limit: 600, windowSeconds: 60 },
  webhook: { limit: 600, windowSeconds: 60 },
  auth: { limit: 30, windowSeconds: 60 },
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;
const IN_PROGRESS_TTL_SECONDS = 60;
const COMPLETED_TTL_SECONDS = 24 * 60 * 60;

type SecuredRequest = Request & { principal?: Principal };

function metadata<T>(reflector: Reflector, context: ExecutionContext, key: string): T | undefined {
  return reflector.getAllAndOverride<T>(key, [context.getHandler(), context.getClass()]);
}

@Injectable()
export class RouteGroupGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SECURITY_OPTIONS) private readonly options: SecurityOptions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const group = metadata<RouteGroup>(this.reflector, context, ROUTE_GROUP);
    if (!group) throw new DomainError('FORBIDDEN', 'Route is not available.');
    const requiresPrincipal =
      group === 'staff' || metadata<boolean>(this.reflector, context, AUTHENTICATED) === true;
    if (!requiresPrincipal) return true;

    const request = context.switchToHttp().getRequest<SecuredRequest>();
    const principal = (await this.options.resolvePrincipal?.(request)) ?? null;
    if (!principal) throw new DomainError('UNAUTHENTICATED', 'Sign in required.');
    if (group === 'staff') {
      const roles = metadata<string[]>(this.reflector, context, STAFF_ROLES) ?? [];
      if (principal.type !== 'STAFF' || (roles.length > 0 && !roles.includes(principal.role)))
        throw new DomainError('FORBIDDEN', 'Not allowed.');
    }
    request.principal = principal;
    return true;
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SECURITY_OPTIONS) private readonly options: SecurityOptions,
    @Inject(SECURITY_STORE) private readonly store: SecurityStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const group = metadata<RouteGroup>(this.reflector, context, ROUTE_GROUP);
    if (!group) return true;
    const override = metadata<RateLimitRule | false>(this.reflector, context, RATE_LIMIT);
    const rule = override ?? this.options.rateLimits?.[group] ?? DEFAULT_RATE_LIMITS[group];
    if (!rule) return true;

    const http = context.switchToHttp();
    const bucket =
      override === undefined ? group : `${context.getClass().name}.${context.getHandler().name}`;
    const client = fingerprint(http.getRequest<Request>().ip ?? 'unknown');
    let hit: { count: number; retryAfterSeconds: number };
    try {
      hit = await this.store.hit(bucket, client, rule.windowSeconds);
    } catch (error) {
      if (group === 'auth') {
        this.logger.error({ err: error }, 'Authentication rate limit unavailable');
        throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');
      }
      this.logger.warn({ err: error }, 'Rate limit unavailable, allowing request');
      return true;
    }
    if (hit.count <= rule.limit) return true;
    http.getResponse<Response>().setHeader('Retry-After', String(hit.retryAfterSeconds));
    throw new DomainError('RATE_LIMITED', 'Too many requests.');
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SECURITY_OPTIONS) private readonly options: SecurityOptions,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;
    if (metadata<RouteGroup>(this.reflector, context, ROUTE_GROUP) === 'webhook') return true;

    const mediaType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (
      !this.options.corsAllowlist.matches(request.headers.origin) ||
      request.headers['x-requested-with'] !== 'ecomdy' ||
      mediaType !== 'application/json'
    )
      throw new DomainError('CSRF_REJECTED', 'Request rejected.');
    return true;
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(',')}}`;
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SECURITY_STORE) private readonly store: SecurityStore,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const request = http.getRequest<SecuredRequest>();
    const response = http.getResponse<Response>();
    const group = metadata<RouteGroup>(this.reflector, context, ROUTE_GROUP);
    if (request.method !== 'POST' || group === 'webhook') return next.handle();

    const supplied = request.headers['idempotency-key'];
    if (supplied === undefined) {
      if (metadata<boolean>(this.reflector, context, IDEMPOTENCY_REQUIRED))
        throw new DomainError('VALIDATION_FAILED', 'Idempotency-Key header is required.');
      return next.handle();
    }
    if (typeof supplied !== 'string' || !IDEMPOTENCY_KEY.test(supplied))
      throw new DomainError('VALIDATION_FAILED', 'Invalid Idempotency-Key header.');

    const principal = request.principal;
    const actor = principal?.type === 'STAFF' ? principal.agentId : (request.ip ?? 'unknown');
    const scope = fingerprint(`${actor}\n${request.method}\n${request.path}`);
    const print = fingerprint(`${request.originalUrl}\n${stableJson(request.body)}`);

    const state = await this.guardRedis(() =>
      this.store.begin(scope, supplied, print, IN_PROGRESS_TTL_SECONDS),
    );
    if (state.state === 'conflict')
      throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key was used for another body.');
    if (state.state === 'in_progress')
      throw new DomainError('CONFLICT', 'A request with this Idempotency-Key is in progress.');
    if (state.state === 'done') {
      const stored = JSON.parse(state.response) as { status: number; body?: unknown };
      response.status(stored.status);
      response.setHeader('Idempotent-Replayed', 'true');
      return of(stored.body);
    }

    return next.handle().pipe(
      catchError((error: unknown) =>
        from(this.store.abandon(scope, supplied).catch(() => undefined)).pipe(
          mergeMap(() => throwError(() => error)),
        ),
      ),
      mergeMap(async (body: unknown) => {
        const stored = JSON.stringify({ status: response.statusCode, body });
        try {
          await this.store.complete(scope, supplied, print, stored, COMPLETED_TTL_SECONDS);
        } catch (error) {
          this.logger.error({ err: error }, 'Could not store the idempotent response');
        }
        return body;
      }),
    );
  }

  private async guardRedis<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      this.logger.error({ err: error }, 'Idempotency store unavailable');
      throw new DomainError('UPSTREAM_UNAVAILABLE', 'Try again later.');
    }
  }
}

export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new DomainError(
      'VALIDATION_FAILED',
      'Invalid request.',
      result.error.issues.map((issue) => ({
        path: issue.path.map((part) => (typeof part === 'symbol' ? String(part) : part)),
        code: issue.code,
        message: issue.message,
      })),
    );
  }
}

@Module({})
export class SecurityModule {
  static forRoot<TDependencies extends unknown[]>(options: {
    inject: symbol[];
    useFactory: (...dependencies: TDependencies) => SecurityOptions;
    imports?: ModuleMetadata['imports'];
  }): DynamicModule {
    return {
      module: SecurityModule,
      imports: options.imports,
      providers: [
        { provide: SECURITY_OPTIONS, inject: options.inject, useFactory: options.useFactory },
        { provide: APP_GUARD, useClass: RouteGroupGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
    };
  }
}
