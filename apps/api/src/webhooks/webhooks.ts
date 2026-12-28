import {
  Controller,
  HttpCode,
  Inject,
  Module,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { type Core, DomainError, type WebhookProvider } from '@ecomdy/core';
import type { Request } from 'express';
import { CORE } from '../bootstrap/tokens';
import { WebhookRoute } from '../security/security';

export const LARK_PROVIDER = Symbol('LARK_PROVIDER');

export const unconfiguredLarkProvider: WebhookProvider = {
  name: 'lark',
  verifier: { verify: () => false },
  parse: () => {
    throw new DomainError('UNAUTHENTICATED', 'Lark adapter is not configured.');
  },
};

@WebhookRoute()
@Controller('webhooks')
export class WebhooksController {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(LARK_PROVIDER) private readonly lark: WebhookProvider,
  ) {}

  @Post('lark')
  @HttpCode(200)
  async receiveLark(@Req() request: RawBodyRequest<Request>) {
    if (!request.rawBody) throw new DomainError('BAD_REQUEST', 'A JSON request body is required.');
    const result = await this.core.webhooks.ingest(this.lark, {
      rawBody: request.rawBody,
      headers: request.headers,
    });
    return { data: { received: true, duplicate: result.duplicate } };
  }
}

@Module({
  controllers: [WebhooksController],
  providers: [{ provide: LARK_PROVIDER, useValue: unconfiguredLarkProvider }],
})
export class WebhooksModule {}
