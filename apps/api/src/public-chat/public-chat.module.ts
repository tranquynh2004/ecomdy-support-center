import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
  Logger,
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
import { customerTokenHash, ensureCustomerChatToken, readCustomerChatToken } from './guest-cookie';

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
  private readonly logger = new Logger(PublicChatController.name);

  constructor(@Inject(CORE) private readonly core: Core) {}

  private async relatedArticles(text: string) {
    try {
      const result = await this.core.helpCenter.search({ q: text.slice(0, 200), limit: 5 });
      return result.data;
    } catch (error) {
      this.logger.warn({ err: error }, 'Article suggestions unavailable');
      return [];
    }
  }

  private async replyTo(text: string) {
    const [answer, found] = await Promise.all([
      this.core.botAnswers.matchPublic(text),
      this.relatedArticles(text),
    ]);
    return {
      text: answer?.answer ?? this.core.botAnswers.answerFromArticles(text, found),
      appealOffer: answer?.issueType === 'ACCOUNT_BLOCKED',
      articles: found.map(({ id, slug, title }) => ({ id, slug, title })),
    };
  }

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
  @RateLimit({ limit: 120, windowSeconds: 60 })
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

  @Delete('conversations/:id')
  @HttpCode(204)
  @RateLimit({ limit: 20, windowSeconds: 60 })
  async hideConversation(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatEmptyInputSchema)) _body: CustomerChatEmptyInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    noStore(response);
    const token = requireToken(request);
    await this.core.conversations.hideCustomerConversation(
      customerTokenHash(token),
      id,
      request.id,
    );
  }

  @Delete('conversations')
  @HttpCode(204)
  @RateLimit({ limit: 10, windowSeconds: 60 })
  async hideAllConversations(
    @Req() request: RequestWithId,
    @Body(new ZodValidationPipe(customerChatEmptyInputSchema)) _body: CustomerChatEmptyInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    noStore(response);
    const token = requireToken(request);
    await this.core.conversations.hideAllCustomerConversations(
      customerTokenHash(token),
      request.id,
    );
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
    const tokenHash = customerTokenHash(token);
    await this.core.conversations.getCustomer(tokenHash, id);
    const appeal = await this.core.appeals.submitCustomerAppeal(tokenHash, id, body, request.id);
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
    const reply = await this.replyTo(input.text);
    const data = await this.core.conversations.startCustomer(
      customerTokenHash(token),
      input.text,
      reply.text,
      reply.appealOffer,
      request.id,
      reply.articles,
    );
    noStore(response);
    return { data };
  }

  @Post('conversations/:id/messages')
  @RateLimit({ limit: 30, windowSeconds: 60 })
  async send(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatMessageInputSchema)) body: CustomerChatMessageInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const input = body;
    const reply = await this.replyTo(input.text);
    const token = requireToken(request);
    await this.core.conversations.sendCustomer(
      customerTokenHash(token),
      id,
      input.text,
      reply.text,
      reply.appealOffer,
      request.id,
      reply.articles,
    );
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }

  @Post('conversations/:id/handoff')
  @RateLimit({ limit: 30, windowSeconds: 60 })
  async handoff(
    @Req() request: RequestWithId,
    @Param('id', new ZodValidationPipe(objectIdSchema)) id: string,
    @Body(new ZodValidationPipe(customerChatEmptyInputSchema)) _body: CustomerChatEmptyInput,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = requireToken(request);
    await this.core.conversations.handoffCustomer(customerTokenHash(token), id, request.id);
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
    const tokenHash = customerTokenHash(token);
    const appeal = await this.core.appeals.getCustomerAppeal(tokenHash, id);
    if (appeal?.status === 'SENT' || appeal?.status === 'IN_REVIEW')
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'An appeal awaiting a decision cannot be marked as solved.',
      );
    await this.core.conversations.resolveCustomer(tokenHash, id, request.id);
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
    await this.core.conversations.rateCustomer(customerTokenHash(token), id, input, request.id);
    noStore(response);
    return { data: await this.customerDetail(token, id) };
  }
}

@Module({ controllers: [PublicChatController] })
export class PublicChatModule {}
