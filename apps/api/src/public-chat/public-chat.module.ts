import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  type CustomerChatListQuery,
  type CustomerChatEmptyInput,
  type CustomerChatMessageInput,
  type CustomerChatRatingInput,
  type CustomerChatSummary,
  type PaginationMeta,
  customerChatListQuerySchema,
  customerChatEmptyInputSchema,
  customerChatMessageInputSchema,
  customerChatRatingInputSchema,
  customerAppealLookupInputSchema,
  customerAppealInputSchema,
  type CustomerAppealInput,
  type CustomerAppealLookupInput,
  objectIdSchema,
} from '@ecomdy/contracts';
import { type Core, DomainError } from '@ecomdy/core';
import type { Request, Response } from 'express';
import { CORE } from '../bootstrap/tokens';
import { PublicRoute, RateLimit, ZodValidationPipe } from '../security/security';
import {
  customerTokenHash,
  ensureCustomerChatToken,
  readCustomerChatToken,
} from './guest-cookie';

type RequestWithId = Request & { id?: string };

function noStore(response: Response) {
  response.setHeader('Cache-Control', 'no-store');
}

function requireToken(request: Request): string {
  const token = readCustomerChatToken(request);
  if (!token) throw new DomainError('UNAUTHENTICATED', 'Guest chat access is required.');
  return token;
}

@PublicRoute()
@Controller('public/chat')
export class PublicChatController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  private async customerDetail(token: string, id: string) {
    const tokenHash = customerTokenHash(token);
    const detail = await this.core.conversations.getCustomer(tokenHash, id);
    const appeal = await this.core.appeals.getCustomerAppeal(tokenHash, id);
    return { ...detail, appeal };
  }

  @Get('session')
  @RateLimit({ limit: 30, windowSeconds: 60 })
  session(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    ensureCustomerChatToken(request, response);
    noStore(response);
    return { data: { ready: true } };
  }

  @Get('appeals/lookup')
  @RateLimit({ limit: 10, windowSeconds: 60 })
  async lookupAppeal(
    @Query(new ZodValidationPipe(customerAppealLookupInputSchema))
    input: CustomerAppealLookupInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    noStore(response);
    return { data: await this.core.appeals.lookupCustomerAppeal(input.accountId) };
  }

  @Get('conversations')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  async list(
    @Req() request: Request,
    @Query(new ZodValidationPipe(customerChatListQuerySchema)) query: CustomerChatListQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: CustomerChatSummary[]; meta: PaginationMeta }> {
    noStore(response);
    const token = readCustomerChatToken(request);
    if (!token) return { data: [], meta: { hasMore: false, nextCursor: null } };
    return this.core.conversations.listCustomer(customerTokenHash(token), query);
  }

  @Get('conversations/:id')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  async get(
    @Req() request: Request,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    noStore(response);
    return {
      data: await this.customerDetail(requireToken(request), id),
    };
  }

  @Post('conversations/:id/appeals')
  @RateLimit({ limit: 5, windowSeconds: 60 })
  async submitAppeal(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerAppealInputSchema)) body: CustomerAppealInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = requireToken(request);
    const appeal = await this.core.appeals.submitCustomerAppeal(
      customerTokenHash(token),
      id,
      body,
      request.id,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id).then((detail) => ({ ...detail, appeal })) };
  }

  @Post('conversations')
  @RateLimit({ limit: 15, windowSeconds: 60 })
  async start(
    @Req() request: RequestWithId,
    @Body(new ZodValidationPipe(customerChatMessageInputSchema)) body: CustomerChatMessageInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = ensureCustomerChatToken(request, response);
    const input = body;
    const answer = await this.core.botAnswers.matchPublic(input.text);
    const data = await this.core.conversations.startCustomer(
      customerTokenHash(token),
      input.text,
      answer?.answer ?? null,
      answer?.issueType === 'ACCOUNT_BLOCKED',
      request.id,
    );
    noStore(response);
    return { data };
  }

  @Post('conversations/:id/messages')
  @RateLimit({ limit: 20, windowSeconds: 60 })
  async send(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatMessageInputSchema)) body: CustomerChatMessageInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const input = body;
    const answer = await this.core.botAnswers.matchPublic(input.text);
    const token = requireToken(request);
    await this.core.conversations.sendCustomer(
      customerTokenHash(token),
      id,
      input.text,
      answer?.answer ?? null,
      answer?.issueType === 'ACCOUNT_BLOCKED',
      request.id,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }

  @Post('conversations/:id/handoff')
  @RateLimit({ limit: 10, windowSeconds: 60 })
  async handoff(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatEmptyInputSchema)) _body: CustomerChatEmptyInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = requireToken(request);
    await this.core.conversations.handoffCustomer(
      customerTokenHash(token),
      id,
      request.id,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }

  @Post('conversations/:id/resolution')
  @RateLimit({ limit: 10, windowSeconds: 60 })
  async resolve(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatEmptyInputSchema)) _body: CustomerChatEmptyInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = requireToken(request);
    await this.core.conversations.resolveCustomer(
      customerTokenHash(token),
      id,
      request.id,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }

  @Post('conversations/:id/rating')
  @RateLimit({ limit: 20, windowSeconds: 60 })
  async rate(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatRatingInputSchema)) body: CustomerChatRatingInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const input = body;
    const token = requireToken(request);
    await this.core.conversations.rateCustomer(
      customerTokenHash(token),
      id,
      input,
      request.id,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }
}

@Module({ controllers: [PublicChatController] })
export class PublicChatModule {}
