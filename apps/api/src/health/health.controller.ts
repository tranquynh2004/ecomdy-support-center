import { Controller, Get, Res } from '@nestjs/common';
import { readyResponseSchema, type ReadyResponse } from '@ecomdy/contracts';
import type { Response } from 'express';
import { OpsRoute } from '../security/security';
import { ReadinessService } from '../bootstrap/readiness.service';

/** Ops routes: no auth, no envelope, excluded from the /api/v1 prefix. */
@OpsRoute()
@Controller()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('health')
  health() {
    return { status: 'ok' as const };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadyResponse> {
    const checks = await this.readiness.check();
    const body = readyResponseSchema.parse({
      status: checks.mongo && checks.redis ? 'ok' : 'degraded',
      checks,
    });
    if (body.status !== 'ok') response.status(503);
    return body;
  }
}
