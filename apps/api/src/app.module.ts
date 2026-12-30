import { Module } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { LoggerModule } from 'nestjs-pino';
import type { Core } from '@ecomdy/core';
import { AuthModule } from './auth/auth.module';
import { readSessionToken, sessionCookieName } from './auth/cookies';
import { InfrastructureModule } from './bootstrap/infrastructure.module';
import { CORE } from './bootstrap/tokens';
import { getEnv } from './config/env';
import { HealthController } from './health/health.controller';
import { HelpModule } from './help/help.module';
import { PublicChatModule } from './public-chat/public-chat.module';
import { SecurityModule } from './security/security';
import { StaffReadModule } from './staff/staff-read.module';
import { WebhooksModule } from './webhooks/webhooks';

const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: getEnv().LOG_LEVEL,
        genReqId: (request, response) => {
          const supplied = request.headers['x-request-id'];
          const id =
            typeof supplied === 'string' && REQUEST_ID.test(supplied) ? supplied : randomUUID();
          response.setHeader('X-Request-Id', id);
          return id;
        },
        redact: {
          paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
          censor: '[redacted]',
        },
        autoLogging: { ignore: (request) => request.url === '/health' || request.url === '/ready' },
      },
    }),
    InfrastructureModule,
    AuthModule,
    HelpModule,
    PublicChatModule,
    StaffReadModule,
    SecurityModule.forRoot({
      inject: [CORE],
      useFactory: (core: Core) => ({
        corsAllowlist: getEnv().corsAllowlist,
        resolvePrincipal: async (request) => {
          const env = getEnv();
          const token = readSessionToken(request.headers.cookie, sessionCookieName(env));
          return token ? core.identity.auth.resolveSession(token) : null;
        },
      }),
    }),
    WebhooksModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
