import { Controller, Get, Inject, Module, Param, Query, Req, Res } from '@nestjs/common';
import {
  objectIdSchema,
  staffBotAnswersQuerySchema,
  staffConversationQuerySchema,
  staffSavedRepliesQuerySchema,
} from '@ecomdy/contracts';
import { type Core, DomainError, type Principal } from '@ecomdy/core';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CORE } from '../bootstrap/tokens';
import { StaffRoute } from '../security/security';

type StaffRequest = Request & { principal?: Principal };

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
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

function currentPrincipal(request: StaffRequest): Principal {
  if (!request.principal) throw new DomainError('UNAUTHENTICATED', 'Sign in required.');
  return request.principal;
}

@StaffRoute()
@Controller('staff')
export class StaffReadController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Get('saved-replies')
  async savedReplies(
    @Query() query: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return this.core.savedReplies.list(
      currentPrincipal(request),
      parse(staffSavedRepliesQuerySchema, query),
    );
  }

  @Get('bot-answers')
  async botAnswers(
    @Query() query: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return this.core.botAnswers.list(
      currentPrincipal(request),
      parse(staffBotAnswersQuerySchema, query),
    );
  }

  @Get('conversations')
  async conversations(
    @Query() query: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return this.core.conversations.list(
      currentPrincipal(request),
      parse(staffConversationQuerySchema, query),
    );
  }

  @Get('conversations/:id')
  async conversation(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return { data: await this.core.conversations.get(currentPrincipal(request), parsedId) };
  }
}

@Module({ controllers: [StaffReadController] })
export class StaffReadModule {}
