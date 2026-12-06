import { Body, Controller, Headers, HttpCode, HttpException, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../../shared/auth/public.decorator';
import { monitor } from '../application/monitor-recorder';
import { OptionalPrincipalResolver } from '../application/optional-principal.resolver';
import { redactUrlSecrets } from '../application/redact';
import { ClientEventsAcceptedResponse, ClientEventsDto } from './client-events.dto';

/** Events one IP may report per minute (a crash loop must not flood the log). */
const PER_IP_PER_MINUTE = 120;

/**
 * MONITOR-1 — intake for errors from the web and mobile apps (crashes,
 * unhandled promise rejections, failed API calls) with the user's last actions
 * (breadcrumbs). Public on purpose: an app must be able to report a crash on
 * its login screen. A bearer token, when sent, is verified to attribute the
 * report — identity is never taken from the body.
 */
@ApiTags('Monitoring')
@Public()
@Controller('monitoring')
export class ClientEventsController {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly principals: OptionalPrincipalResolver) {}

  @Post('client-events')
  @HttpCode(200)
  @ApiOperation({ summary: 'Report client-side errors (web / mobile apps).' })
  @ApiOkResponse({ type: ClientEventsAcceptedResponse })
  async report(
    @Body() dto: ClientEventsDto,
    @Req() req: Request,
    @Headers('authorization') authorization?: string,
  ): Promise<ClientEventsAcceptedResponse> {
    const ip = req.ip ?? 'unknown';
    const allowed = this.admit(ip, dto.events.length);
    if (allowed === 0) {
      throw new HttpException(
        { code: 'TOO_MANY_REQUESTS', message: 'Too many error reports. Try again in a minute.' },
        429,
      );
    }

    const principal = await this.principals.resolve(authorization);
    for (const e of dto.events.slice(0, allowed)) {
      // createdAt is always server time (device clocks drift; a report must not be
      // able to place itself in the past or future). The device's own time stays
      // in context.occurredAt.
      monitor.record({
        kind: 'CLIENT',
        level: e.level,
        source: e.source,
        requestId: e.requestId ?? null,
        // Page URLs can carry secrets (?token= on reset / verify links).
        path: redactUrlSecrets(e.url),
        action: e.type,
        errorCode: e.errorCode ?? null,
        message: redactUrlSecrets(e.message),
        stack: e.stack ?? null,
        context: {
          ...(e.context ?? {}),
          ...(e.breadcrumbs?.length
            ? {
                breadcrumbs: e.breadcrumbs.map((b) => ({
                  ...b,
                  message: redactUrlSecrets(typeof b.message === 'string' ? b.message : null),
                })),
              }
            : {}),
          ...(e.occurredAt ? { occurredAt: e.occurredAt } : {}),
          reportedVia: req.requestId,
        },
        ...principal,
        ip,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
        appVersion: e.appVersion ?? null,
      });
    }
    return { accepted: Math.min(allowed, dto.events.length) };
  }

  /** How many of `n` events this IP may still report this minute. */
  private admit(ip: string, n: number): number {
    const now = Date.now();
    let w = this.windows.get(ip);
    if (!w || now - w.start >= 60_000) {
      w = { start: now, count: 0 };
      this.windows.set(ip, w);
      if (this.windows.size > 10_000) {
        for (const [k, v] of this.windows) if (now - v.start >= 60_000) this.windows.delete(k);
      }
    }
    const allowed = Math.max(0, Math.min(n, PER_IP_PER_MINUTE - w.count));
    w.count += allowed;
    return allowed;
  }
}
