import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { MonitorActorType, MonitorLevelName } from '../application/monitor-event';
import { monitor, MonitorRecorder } from '../application/monitor-recorder';
import { stripQuery } from '../application/redact';

/**
 * MONITOR-1 — request monitoring (an Express middleware mounted first in
 * main.ts, so it sees every HTTP request, including ones rejected by guards,
 * validation, or body parsing).
 *
 *  1. Assigns a request id (always server-generated), exposes it as
 *     `req.requestId` and the `X-Request-Id` response header. Error bodies carry
 *     it too, so a user can quote it and support finds the exact request.
 *  2. When the response finishes, records a REQUEST event with who (staff /
 *     platform admin / consumer / device), where (org / restaurant / branch),
 *     what (method, route, status, duration) and — for failures — the error the
 *     exception filters left on `res.locals.monitorError`.
 *
 * What is recorded: every write (POST/PUT/PATCH/DELETE), every 4xx/5xx, every
 * read slower than MONITOR_SLOW_MS, and all reads when MONITOR_LOG_READS=true.
 * Health checks, docs, sockets and the client-event intake itself are skipped;
 * successful hub↔cloud sync traffic is skipped (only its failures are kept).
 */

export interface MonitoredError {
  code: string;
  message: string;
  stack?: string;
  name?: string;
  details?: unknown;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** MONITOR-1: correlation id of this request (also the X-Request-Id header). */
      requestId?: string;
      consumerUser?: { sub: string };
    }
  }
}

export interface RequestMonitorOptions {
  source: string;
  slowMs: number;
  logReads: boolean;
  /** none | errors (default) | all — when the redacted body is stored. */
  captureBody: 'none' | 'errors' | 'all';
  recorder?: MonitorRecorder;
}

const SKIP_PREFIXES = ['/health', '/docs', '/socket.io', '/monitoring/client-events', '/favicon'];
/** Successful high-frequency machine traffic — only failures are recorded. */
const QUIET_ON_SUCCESS = ['/edge-sync/', '/edge/', '/setup/status'];
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/**
 * Bodies here carry credentials that key-based redaction cannot recognise
 * (OTP / pairing `code`, PEM keys, PINs, passwords) — never stored, even on failure.
 */
const SENSITIVE_BODY_PATH =
  /(^|\/)(auth|login|logout|refresh|password|pin|pins|otp|verify|pair|pairing-code|provision|setup|fiscal|hdm|paynet|payments\/settings|staff-pins|phone)(\/|$|-)/i;

export function requestMonitorMiddleware(opts: RequestMonitorOptions) {
  const recorder = opts.recorder ?? monitor;
  return function monitorRequest(req: Request, res: Response, next: NextFunction): void {
    // Always server-generated: a client-chosen id could graft fake events onto a
    // real request in the monitoring view.
    const requestId = randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const started = process.hrtime.bigint();
    res.on('finish', () => {
      try {
        const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
        recordFinished(req, res, durationMs, opts, recorder);
      } catch {
        // never let monitoring affect the response
      }
    });
    next();
  };
}

function recordFinished(
  req: Request,
  res: Response,
  durationMs: number,
  opts: RequestMonitorOptions,
  recorder: MonitorRecorder,
): void {
  if (!recorder.isEnabled) return;
  const path = stripQuery(req.originalUrl || req.url || '');
  if (SKIP_PREFIXES.some((p) => path.startsWith(p))) {
    return;
  }
  const status = res.statusCode;
  const isRead = READ_METHODS.has(req.method);
  const failed = status >= 400;
  const slow = durationMs >= opts.slowMs;
  if (!failed && QUIET_ON_SUCCESS.some((p) => path.startsWith(p))) return;
  if (!failed && !slow && isRead && !opts.logReads) return;
  if (req.method === 'OPTIONS' && !failed) return;

  const error = (res.locals as { monitorError?: MonitoredError }).monitorError;
  const route = routePattern(req);
  const level: MonitorLevelName =
    status >= 500 ? 'ERROR' : status === 401 ? 'INFO' : failed ? 'WARN' : slow ? 'WARN' : 'INFO';

  // Scanner / bad-client noise: unmatched routes and 401s share ONE fingerprint per
  // IP, so the recorder's storm limit (N per minute) caps them, and the message
  // never carries the probed URL's query string.
  const unmatched = !route && status === 404;
  let fingerprint: string | null = null;
  let message = error?.message ?? null;
  if (unmatched) {
    fingerprint = `unmatched-404|${req.ip ?? '-'}`;
    message = `No route for ${req.method} ${path}`;
  } else if (status === 401) {
    fingerprint = `auth-401|${req.ip ?? '-'}`;
  }

  const sensitive = SENSITIVE_BODY_PATH.test(path);
  const storeBody =
    !sensitive &&
    (opts.captureBody === 'all' || (opts.captureBody === 'errors' && failed && !isRead));
  const context: Record<string, unknown> = {};
  if (req.params && Object.keys(req.params).length) context.params = req.params;
  if (req.query && Object.keys(req.query as object).length) context.query = req.query;
  if (storeBody && req.body && typeof req.body === 'object' && Object.keys(req.body).length) {
    context.body = req.body;
  } else if (sensitive && failed && !isRead) {
    context.body = '[not stored: sensitive route]';
  }
  if (error?.details !== undefined) context.errorDetails = error.details;
  if (slow) context.slow = true;
  const clientApp = header(req, 'x-client-app');
  if (clientApp) context.clientApp = clientApp;
  const deviceId = header(req, 'x-device-id');
  if (deviceId) context.deviceId = deviceId;

  const actor = describeActor(req);
  recorder.record({
    kind: 'REQUEST',
    level,
    source: opts.source,
    requestId: req.requestId ?? null,
    method: req.method,
    path,
    route,
    statusCode: status,
    durationMs,
    action: `${req.method} ${route ?? path}`,
    errorCode: error?.code ?? (failed ? `HTTP_${status}` : null),
    message: message ?? (slow && !failed ? `Slow request (${Math.round(durationMs)} ms)` : null),
    stack: status >= 500 ? (error?.stack ?? null) : null,
    context: Object.keys(context).length ? context : null,
    ...actor,
    ip: req.ip ?? null,
    userAgent: header(req, 'user-agent'),
    appVersion: header(req, 'x-app-version'),
    fingerprint,
  });
}

/** Route pattern (/orders/:id) when Express matched one, else null. */
function routePattern(req: Request): string | null {
  const r = (req as Request & { route?: { path?: unknown } }).route;
  if (r && typeof r.path === 'string') return `${req.baseUrl ?? ''}${r.path}` || null;
  return null;
}

function header(req: Request, name: string): string | null {
  const v = req.headers[name];
  return typeof v === 'string' && v ? v : null;
}

/** Who made the request — read from what the auth guards attached. */
export function describeActor(req: Request): {
  actorType: MonitorActorType;
  actorId: string | null;
  organizationId: string | null;
  restaurantId: string | null;
  branchId: string | null;
} {
  const tenant = req.tenant;
  if (req.platformUser?.sub) {
    return {
      actorType: 'PLATFORM',
      actorId: req.platformUser.sub,
      organizationId: tenant?.organizationId ?? null,
      restaurantId: tenant?.restaurantId ?? null,
      branchId: tenant?.branchId ?? null,
    };
  }
  if (req.user?.sub) {
    return {
      actorType: 'STAFF',
      actorId: req.user.sub,
      organizationId: tenant?.organizationId ?? req.user.organizationId ?? null,
      restaurantId: tenant?.restaurantId ?? req.user.restaurantId ?? null,
      branchId: tenant?.branchId ?? req.user.branchId ?? header(req, 'x-branch-id'),
    };
  }
  if (req.consumerUser?.sub) {
    return {
      actorType: 'CONSUMER',
      actorId: req.consumerUser.sub,
      organizationId: tenant?.organizationId ?? null,
      restaurantId: tenant?.restaurantId ?? null,
      branchId: tenant?.branchId ?? null,
    };
  }
  return {
    actorType: header(req, 'x-device-secret') ? 'DEVICE' : 'ANONYMOUS',
    actorId: null,
    organizationId: tenant?.organizationId ?? null,
    restaurantId: tenant?.restaurantId ?? null,
    branchId: tenant?.branchId ?? null,
  };
}
