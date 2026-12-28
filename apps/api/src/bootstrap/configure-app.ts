import { RequestMethod } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import type { ApiEnv } from '../config/env';

export function configureApp(
  app: NestExpressApplication,
  env: Pick<ApiEnv, 'TRUST_PROXY_HOPS' | 'corsAllowlist'>,
): void {
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(helmet());

  app.enableCors({
    origin: (origin, callback) => callback(null, !origin || env.corsAllowlist.matches(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-Requested-With', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After', 'Idempotent-Replayed'],
    maxAge: 600,
  });

  app.setGlobalPrefix('api/v1', {
    exclude: ['health', 'ready', { path: 'webhooks/lark', method: RequestMethod.POST }],
  });
  app.useGlobalFilters(new HttpExceptionFilter());
}
