import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  objectIdSchema,
  staffBotAnswersQuerySchema,
  staffBotAnswerInputSchema,
  staffBotAnswerPatchSchema,
  staffConversationAssigneeSchema,
  staffConversationQuerySchema,
  staffConversationReplySchema,
  staffConversationTextSchema,
  staffConversationUrgencySchema,
  staffSavedRepliesQuerySchema,
  staffSavedReplyInputSchema,
  staffTeamSettingsPatchSchema,
  staffUrgencyRulesQuerySchema,
  staffUrgencyRuleInputSchema,
  staffAppealsQuerySchema,
  staffAppealDecisionSchema,
  commonIssuesPeriodSchema,
  type CommonIssuesPeriod,
  staffNotificationReadInputSchema,
  staffAccountInputSchema,
  staffAccountPatchSchema,
} from '@ecomdy/contracts';
import { type Core, DomainError, type Principal } from '@ecomdy/core';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { CORE } from '../bootstrap/tokens';
import { StaffRoute, ZodValidationPipe } from '../security/security';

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

  @Get('accounts')
  async accounts(
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return { data: await this.core.identity.accounts.list(currentPrincipal(request)) };
  }

  @Post('accounts')
  async createAccount(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.identity.accounts.create(
        currentPrincipal(request),
        parse(staffAccountInputSchema, body),
        requestId(request),
      ),
    };
  }

  @Patch('accounts/:id')
  async updateAccount(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.identity.accounts.update(
        currentPrincipal(request),
        parse(objectIdSchema, id),
        parse(staffAccountPatchSchema, body),
        requestId(request),
      ),
    };
  }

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

  @Post('bot-answers')
  async createBotAnswer(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.botAnswers.create(
        currentPrincipal(request),
        parse(staffBotAnswerInputSchema, body),
        requestId(request),
      ),
    };
  }

  @Put('bot-answers/:id')
  async updateBotAnswer(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.botAnswers.update(
        currentPrincipal(request),
        parse(objectIdSchema, id),
        parse(staffBotAnswerPatchSchema, body),
        requestId(request),
      ),
    };
  }

  @Delete('bot-answers/:id')
  async deleteBotAnswer(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    await this.core.botAnswers.delete(currentPrincipal(request), parsedId, requestId(request));
    return { data: { id: parsedId } };
  }

  @Post('saved-replies')
  async createSavedReply(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.savedReplies.create(
        currentPrincipal(request),
        parse(staffSavedReplyInputSchema, body),
        requestId(request),
      ),
    };
  }

  @Put('saved-replies/:id')
  async updateSavedReply(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.savedReplies.update(
        currentPrincipal(request),
        parse(objectIdSchema, id),
        parse(staffSavedReplyInputSchema.partial(), body),
        requestId(request),
      ),
    };
  }

  @Delete('saved-replies/:id')
  async deleteSavedReply(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    await this.core.savedReplies.delete(currentPrincipal(request), parsedId, requestId(request));
    return { data: { id: parsedId } };
  }

  @Get('urgency-rules')
  async urgencyRules(
    @Query() query: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return this.core.teamSettings.listUrgencyRules(
      currentPrincipal(request),
      parse(staffUrgencyRulesQuerySchema, query),
    );
  }

  @Post('urgency-rules')
  async createUrgencyRule(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.teamSettings.createUrgencyRule(
        currentPrincipal(request),
        parse(staffUrgencyRuleInputSchema, body),
        requestId(request),
      ),
    };
  }

  @Put('urgency-rules/:id')
  async updateUrgencyRule(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.teamSettings.updateUrgencyRule(
        currentPrincipal(request),
        parse(objectIdSchema, id),
        parse(staffUrgencyRuleInputSchema, body),
        requestId(request),
      ),
    };
  }

  @Delete('urgency-rules/:id')
  async deleteUrgencyRule(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const parsedId = parse(objectIdSchema, id);
    await this.core.teamSettings.deleteUrgencyRule(
      currentPrincipal(request),
      parsedId,
      requestId(request),
    );
    return { data: { id: parsedId } };
  }

  @Get('team-settings')
  async teamSettings(
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return { data: await this.core.teamSettings.get(currentPrincipal(request)) };
  }

  @Put('team-settings')
  async updateTeamSettings(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.teamSettings.update(
        currentPrincipal(request),
        parse(staffTeamSettingsPatchSchema, body),
        requestId(request),
      ),
    };
  }

  @Get('team')
  async team(
    @Query('include') include: string | undefined,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const data = await this.core.identity.team.list(currentPrincipal(request), {
      includePartners: include === 'partners',
    });
    return { data, meta: { nextCursor: null, hasMore: false } };
  }

  @Get('appeals')
  async appeals(
    @Query() query: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return this.core.appeals.list(currentPrincipal(request), parse(staffAppealsQuerySchema, query));
  }

  @Get('activity')
  async activity(
    @Query('limit') limit: string | undefined,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const size = Math.min(Math.max(Number(limit) || 8, 1), 100);
    return { data: await this.core.conversations.listActivity(currentPrincipal(request), size) };
  }

  @Get('common-issues')
  async commonIssues(
    @Query('period', new ZodValidationPipe(commonIssuesPeriodSchema))
    period: CommonIssuesPeriod,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return { data: await this.core.conversations.commonIssues(currentPrincipal(request), period) };
  }

  @Get('most-asked')
  async mostAsked(
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const data = await this.core.conversations.listMostAsked(currentPrincipal(request));
    return { data, meta: { nextCursor: null, hasMore: false } };
  }

  @Get('notifications')
  async notifications(
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return { data: await this.core.notifications.list(currentPrincipal(request)) };
  }

  @Post('notifications/read')
  async markNotificationsRead(
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    const input = parse(staffNotificationReadInputSchema, body);
    return {
      data: await this.core.notifications.markRead(
        currentPrincipal(request),
        input.keys,
        requestId(request),
      ),
    };
  }

  @Get('appeals/:id')
  async appeal(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.appeals.get(currentPrincipal(request), parse(objectIdSchema, id)),
    };
  }

  @Post('appeals/:id/decision')
  async decideAppeal(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: StaffRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('Cache-Control', 'no-store');
    return {
      data: await this.core.appeals.decide(
        currentPrincipal(request),
        parse(objectIdSchema, id),
        parse(staffAppealDecisionSchema, body),
        requestId(request),
      ),
    };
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
