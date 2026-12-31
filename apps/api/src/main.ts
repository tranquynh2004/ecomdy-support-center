import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { getEnv } from './config/env';
import { configureApp } from './bootstrap/configure-app';

async function bootstrap() {
  const env = getEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  app.useLogger(app.get(Logger));

  configureApp(app, env);
  app.enableShutdownHooks();

  const host = process.env.HOST || (env.APP_ENV === 'local' ? '127.0.0.1' : '0.0.0.0');
  await app.listen(env.listenPort, host);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
