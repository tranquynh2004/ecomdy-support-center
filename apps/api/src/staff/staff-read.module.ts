import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  objectIdSchema,
  staffBotAnswersQuerySchema,
  staffConversationAssigneeSchema,
  staffConversationQuerySchema,
  staffConversationReplySchema,
  staffConversationTextSchema,
  staffConversationUrgencySchema,
  staffSavedRepliesQuerySchema,
} from '@ecomdy/contracts';
import { type Core, DomainError, type Principal } from '@ecomdy/core';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CORE } from '../bootstrap/tokens';
import { StaffRoute } from '../security/security';

type StaffRequest = Request & { principal?: Principal; id?: string };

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

function requestId(request: StaffRequest): string | undefined {
  return typeof request.id === 'string' ? request.id : undefined;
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

  @Get('team')
  async team(
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const data = await this.core.identity.team.list(currentPrincipal(request));
    return { data, meta: { nextCursor: null, hasMore: false } };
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

  @Get('conversations/:id/notes')
  async conversationNotes(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    const data = await this.core.conversations.notes(currentPrincipal(request), parsedId);
    return { data, meta: { nextCursor: null, hasMore: false } };
  }

  @Put('conversations/:id/assignee')
  async assignConversation(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'ASSIGN', ...parse(staffConversationAssigneeSchema, body) },
      ),
    };
  }

  @Put('conversations/:id/urgency')
  async changeConversationUrgency(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'CHANGE_URGENCY', ...parse(staffConversationUrgencySchema, body) },
      ),
    };
  }

  @Post('conversations/:id/replies')
  async replyToConversation(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'REPLY', ...parse(staffConversationReplySchema, body) },
      ),
    };
  }

  @Post('conversations/:id/info-requests')
  async requestConversationInfo(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'REQUEST_INFO', ...parse(staffConversationTextSchema, body) },
      ),
    };
  }

  @Post('conversations/:id/notes')
  async addConversationNote(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'ADD_NOTE', ...parse(staffConversationTextSchema, body) },
      ),
    };
  }

  @Post('conversations/:id/escalations')
  async escalateConversation(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    const { text } = parse(staffConversationTextSchema, body);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'ESCALATE', note: text },
      ),
    };
  }

  @Post('conversations/:id/send-backs')
  async sendBackConversation(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    const { text } = parse(staffConversationTextSchema, body);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'SEND_BACK', note: text },
      ),
    };
  }

  @Post('conversations/:id/resolutions')
  async resolveConversation(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'RESOLVE' },
      ),
    };
  }

  @Post('conversations/:id/resolutions/undo')
  async undoConversationResolution(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    return {
      data: await this.core.conversations.mutate(
        currentPrincipal(request),
        parsedId,
        requestId(request),
        { type: 'UNDO_RESOLVE' },
      ),
    };
  }
}

@Module({ controllers: [StaffReadController] })
export class StaffReadModule {}
