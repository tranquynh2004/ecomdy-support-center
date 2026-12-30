import {
  type CanActivate,
  Controller,
  Body,
  type ExecutionContext,
  Get,
  Inject,
  Injectable,
  Logger,
  Module,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  helpArticleFeedbackInputSchema,
  helpArticlesQuerySchema,
  helpSearchQuerySchema,
  helpSlugSchema,
  type HelpArticleFeedbackInput,
} from '@ecomdy/contracts';
import { type Core, DomainError } from '@ecomdy/core';
import type { Request, Response } from 'express';
type Redis = {
  eval: (...args: unknown[]) => Promise<unknown>;
  get: (key: string) => Promise<string | null>;
  set: (...args: unknown[]) => Promise<unknown>;
  incr: (key: string) => Promise<number>;
  pexpire: (key: string, ms: number) => Promise<number>;
};
import type { z } from 'zod';
import { CORE, REDIS } from '../bootstrap/tokens';
import { getEnv } from '../config/env';
import { PublicRoute, RateLimit, ZodValidationPipe } from '../security/security';
import { ensureCustomerChatToken, customerTokenHash } from '../public-chat/guest-cookie';

export const HELP_OPTIONS = Symbol('HELP_OPTIONS');

export interface HelpOptions {
  keyPrefix: string;
  windowSeconds: number;
  readLimit: number;
  searchLimit: number;
}

const CACHE_READ = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
const CACHE_SEARCH = 'public, max-age=30, s-maxage=60';

const INCREMENT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('TTL', KEYS[1]) }
`;

@Injectable()
export class HelpRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(HelpRateLimitGuard.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(HELP_OPTIONS) private readonly options: HelpOptions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const isSearch = context.getHandler().name === 'search';
    const limit = isSearch ? this.options.searchLimit : this.options.readLimit;
    const key = `${this.options.keyPrefix}:${isSearch ? 'search' : 'read'}:${request.ip}`;

    let count: number;
    let ttl: number;
    try {
      [count, ttl] = (await this.redis.eval(INCREMENT, 1, key, this.options.windowSeconds)) as [
        number,
        number,
      ];
    } catch (error) {
      this.logger.warn({ err: error }, 'Rate limit unavailable, allowing request');
      return true;
    }
    if (count <= limit) return true;
    http.getResponse<Response>().setHeader('Retry-After', String(Math.max(ttl, 1)));
    throw new DomainError('RATE_LIMITED', 'Too many requests.');
  }
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new DomainError('VALIDATION_FAILED', 'Invalid request.');
  return result.data;
}

@PublicRoute()
@RateLimit(false)
@Controller('public/help')
@UseGuards(HelpRateLimitGuard)
export class HelpController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Get('categories')
  async categories(@Res({ passthrough: true }) response: Response) {
    const data = await this.core.helpCenter.listCategories();
    response.setHeader('Cache-Control', CACHE_READ);
    return { data };
  }

  @Get('articles')
  async articles(@Query() query: unknown, @Res({ passthrough: true }) response: Response) {
    const page = await this.core.helpCenter.listArticles(parse(helpArticlesQuerySchema, query));
    response.setHeader('Cache-Control', CACHE_READ);
    return page;
  }

  @Get('search')
  async search(@Query() query: unknown, @Res({ passthrough: true }) response: Response) {
    const page = await this.core.helpCenter.search(parse(helpSearchQuerySchema, query));
    response.setHeader('Cache-Control', CACHE_SEARCH);
    return page;
  }

  @Get('articles/:slug')
  async article(@Param('slug') slug: string, @Res({ passthrough: true }) response: Response) {
    if (!helpSlugSchema.safeParse(slug).success)
      throw new DomainError('NOT_FOUND', 'Article not found.');
    const data = await this.core.helpCenter.getArticle(slug);
    response.setHeader('Cache-Control', CACHE_READ);
    return { data };
  }

  @Post('articles/:slug/feedback')
  @RateLimit({ limit: 10, windowSeconds: 60 })
  async feedback(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(helpArticleFeedbackInputSchema))
    body: HelpArticleFeedbackInput,
    @Req() request: Request & { id?: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!helpSlugSchema.safeParse(slug).success)
      throw new DomainError('NOT_FOUND', 'Article not found.');
    const token = ensureCustomerChatToken(request, response);
    const data = await this.core.helpCenter.submitFeedback(
      slug,
      customerTokenHash(token),
      body.helpful,
      request.id,
    );
    response.setHeader('Cache-Control', 'no-store');
    return { data };
  }
}

@Module({
  controllers: [HelpController],
  providers: [
    HelpRateLimitGuard,
    {
      provide: HELP_OPTIONS,
      useFactory: (): HelpOptions => ({
        keyPrefix: `${getEnv().APP_ENV}:ratelimit:help`,
        windowSeconds: 60,
        readLimit: 120,
        searchLimit: 30,
      }),
    },
  ],
})
export class HelpModule {}
