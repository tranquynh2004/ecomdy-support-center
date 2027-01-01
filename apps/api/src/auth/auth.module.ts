import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Logger,
  Module,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  requestEmailOtpSchema,
  verifyEmailOtpSchema,
  type StaffIdentity,
  type VerifyEmailOtp,
  type RequestEmailOtp,
} from '@ecomdy/contracts';
import { type Core, DomainError, type Principal } from '@ecomdy/core';
import type { Request, Response } from 'express';
import { CORE } from '../bootstrap/tokens';
import { getEnv } from '../config/env';
import {
  AuthRoute,
  AuthenticatedAuthRoute,
  RateLimit,
  ZodValidationPipe,
} from '../security/security';
import { clearSessionCookie, readSessionToken, sessionCookie, sessionCookieName } from './cookies';
import { sendOtpEmail } from './otp-email';

type AuthRequest = Request & { id?: string; principal?: Principal };

function requestId(request: AuthRequest): string | undefined {
  return typeof request.id === 'string' ? request.id : undefined;
}

function currentPrincipal(request: AuthRequest): Principal {
  if (!request.principal) throw new DomainError('UNAUTHENTICATED', 'Sign in required.');
  return request.principal;
}

function otpDelivery(): { fixedCode?: string } {
  const env = getEnv();
  if (env.RESEND_API_KEY) return {};
  if (!env.LOCAL_EMAIL_OTP_AUTH_ENABLED || env.APP_ENV !== 'local')
    throw new DomainError('NOT_FOUND', 'Not found.');
  if (!env.LOCAL_STAFF_OTP)
    throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');
  return { fixedCode: env.LOCAL_STAFF_OTP };
}

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(@Inject(CORE) private readonly core: Core) {}

  @AuthRoute()
  @RateLimit({ limit: 10, windowSeconds: 300 })
  @HttpCode(200)
  @Post('email-otp/challenges')
  async requestOtp(
    @Body(new ZodValidationPipe(requestEmailOtpSchema)) body: RequestEmailOtp,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: { challengeId: string } }> {
    const { fixedCode } = otpDelivery();
    response.setHeader('Cache-Control', 'no-store');
    const { challengeId, code } = await this.core.identity.auth.requestOtp(body.email, fixedCode);
    if (!fixedCode && code) {
      void sendOtpEmail(getEnv(), body.email, code).catch((error: unknown) => {
        this.logger.error({ err: error }, 'Sign-in code email failed');
      });
    }
    return { data: { challengeId } };
  }

  @AuthRoute()
  @RateLimit({ limit: 10, windowSeconds: 300 })
  @HttpCode(200)
  @Post('email-otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyEmailOtpSchema)) body: VerifyEmailOtp,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: StaffIdentity }> {
    otpDelivery();
    response.setHeader('Cache-Control', 'no-store');
    const result = await this.core.identity.auth.verifyOtp(
      body.challengeId,
      body.otp,
      requestId(request),
    );
    response.setHeader('Set-Cookie', sessionCookie(getEnv(), result.sessionToken));
    return { data: result.user };
  }

  @AuthenticatedAuthRoute()
  @Get('me')
  async me(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: StaffIdentity }> {
    response.setHeader('Cache-Control', 'no-store');
    const user = await this.core.identity.auth.me(currentPrincipal(request));
    return { data: user };
  }

  @AuthRoute()
  @HttpCode(204)
  @Post('logout')
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const env = getEnv();
    const token = readSessionToken(request.headers.cookie, sessionCookieName(env));
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Set-Cookie', clearSessionCookie(env));
    await this.core.identity.auth.logout(token, requestId(request));
  }
}

@Module({ controllers: [AuthController] })
export class AuthModule {}
