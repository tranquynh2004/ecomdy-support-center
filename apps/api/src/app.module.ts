import { Module } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { LoggerModule } from 'nestjs-pino';
import { InfrastructureModule } from './bootstrap/infrastructure.module';
import { getEnv } from './config/env';
import { HealthController } from './health/health.controller';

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
  ],
  controllers: [HealthController],
})
export class AppModule {}
