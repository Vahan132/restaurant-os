import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { monitor, MonitorRecorder } from '../application/monitor-recorder';

/**
 * MONITOR-1 — Nest logger that prints exactly like the default ConsoleLogger
 * AND records every `Logger.error` / `Logger.warn` in the monitoring log. That
 * catches failures the HTTP layer never sees: event listeners (audit,
 * notifications, KDS), webhooks settled in the background, cron jobs, edge sync,
 * fiscal printing, email sending…
 *
 * The exception filters log 5xx responses too; those are already recorded as
 * the REQUEST event (with stack), so their contexts are not re-recorded here.
 */
const ALREADY_RECORDED_CONTEXTS = new Set([
  'AllExceptionsFilter',
  'DomainExceptionFilter',
  'ExceptionsHandler',
]);

/** Contexts whose WARN lines are routine noise on a healthy system. */
const QUIET_WARN_CONTEXTS = new Set(['NestApplication', 'InstanceLoader', 'RoutesResolver']);

export class MonitorLogger extends ConsoleLogger {
  constructor(
    private readonly source: string,
    private readonly recorder: MonitorRecorder = monitor,
    levels?: LogLevel[],
  ) {
    super();
    if (levels) this.setLogLevels(levels);
  }

  override error(message: unknown, ...optionalParams: unknown[]): void {
    super.error(message, ...(optionalParams as [string?, string?]));
    this.capture('ERROR', message, optionalParams);
  }

  override warn(message: unknown, ...optionalParams: unknown[]): void {
    super.warn(message, ...(optionalParams as [string?]));
    this.capture('WARN', message, optionalParams);
  }

  override fatal(message: unknown, ...optionalParams: unknown[]): void {
    super.fatal(message, ...(optionalParams as [string?]));
    this.capture('FATAL', message, optionalParams);
  }

  private capture(level: 'WARN' | 'ERROR' | 'FATAL', message: unknown, params: unknown[]): void {
    try {
      const { context, stack } = splitParams(level, params);
      if (context && ALREADY_RECORDED_CONTEXTS.has(context)) return;
      if (level === 'WARN' && context && QUIET_WARN_CONTEXTS.has(context)) return;
      const err = message instanceof Error ? message : null;
      const text = err ? err.message : typeof message === 'string' ? message : safeJson(message);
      this.recorder.record({
        kind: context && /Scheduler|Cron|Job/i.test(context) ? 'JOB' : 'LOG',
        level,
        source: this.source,
        action: context ?? null,
        errorCode: err?.name ?? null,
        message: text,
        stack: err?.stack ?? stack ?? null,
        actorType: 'SYSTEM',
      });
    } catch {
      // never break logging
    }
  }
}

/**
 * Nest calls error(message, stack?, context?) / warn(message, context?). The
 * last string param is the context; for error, a multi-line param before it is
 * the stack.
 */
function splitParams(
  level: string,
  params: unknown[],
): { context: string | null; stack: string | null } {
  const strings = params.filter((p): p is string => typeof p === 'string');
  if (strings.length === 0) return { context: null, stack: null };
  const context = strings[strings.length - 1];
  const looksLikeStack = (s: string) => s.includes('\n') || /^\s*at /m.test(s);
  if (level !== 'WARN' && strings.length >= 2) {
    return { context, stack: strings[strings.length - 2] ?? null };
  }
  if (looksLikeStack(context)) return { context: null, stack: context };
  return { context, stack: null };
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}
