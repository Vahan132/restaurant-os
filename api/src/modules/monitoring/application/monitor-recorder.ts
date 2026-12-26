import { capJson, clip, fingerprint as makeFingerprint, redact } from './redact';
import { MonitorEventInput } from './monitor-event';

/**
 * MONITOR-1 — process-wide, framework-free event buffer.
 *
 * Anything can record (the request middleware, exception filters, the Nest
 * logger, process crash handlers — even before Nest finished booting). Events
 * are buffered in memory and written in batches by the writer that
 * MonitorService installs once the database is up, so recording never blocks or
 * fails a request. Guarantees:
 *  - record() never throws;
 *  - the buffer is bounded (oldest INFO events dropped first when full);
 *  - an error that repeats in a storm is rate-limited per fingerprint, and the
 *    next stored copy says how many were suppressed;
 *  - a failed write keeps the batch for the next flush (until the cap).
 */
export type MonitorWriter = (events: MonitorEventInput[]) => Promise<void>;

export interface MonitorSettings {
  enabled: boolean;
  /** Max buffered events (memory bound). */
  maxBuffer: number;
  /** Events written per batch. */
  batchSize: number;
  /** Same-fingerprint WARN/ERROR events kept per minute. */
  perFingerprintPerMinute: number;
}

const DEFAULTS: MonitorSettings = {
  enabled: true,
  maxBuffer: 10_000,
  batchSize: 500,
  perFingerprintPerMinute: 20,
};

interface StormWindow {
  windowStart: number;
  count: number;
  suppressed: number;
}

export class MonitorRecorder {
  private buffer: MonitorEventInput[] = [];
  private writer: MonitorWriter | null = null;
  private flushing: Promise<void> | null = null;
  private storms = new Map<string, StormWindow>();
  private settings: MonitorSettings = { ...DEFAULTS };
  /** Counters exposed on the platform summary (since process start). */
  readonly stats = { recorded: 0, written: 0, dropped: 0, suppressed: 0, writeFailures: 0 };

  configure(settings: Partial<MonitorSettings>): void {
    this.settings = { ...this.settings, ...settings };
  }

  get isEnabled(): boolean {
    return this.settings.enabled;
  }

  setWriter(writer: MonitorWriter | null): void {
    this.writer = writer;
  }

  get pending(): number {
    return this.buffer.length;
  }

  /** Queue one event. Safe to call from anywhere; never throws. */
  record(input: MonitorEventInput, now = Date.now()): void {
    if (!this.settings.enabled) return;
    try {
      const explicitFingerprint = !!input.fingerprint;
      const event = this.normalize(input, now);
      // Problems are storm-limited per fingerprint; so is anything the caller gave an
      // explicit fingerprint (e.g. 401s / unmatched 404s keyed per IP by the middleware).
      const limited = event.level !== 'INFO' || explicitFingerprint;
      if (limited && event.fingerprint && !this.admitStorm(event, now)) return;
      this.stats.recorded++;
      this.buffer.push(event);
      if (this.buffer.length > this.settings.maxBuffer) this.evict();
    } catch {
      // Monitoring must never break the thing it monitors.
    }
  }

  /** Write everything buffered (one batch at a time). Never throws. */
  async flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    if (!this.writer || this.buffer.length === 0) return;
    this.flushing = this.drain().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** Test hook. */
  reset(): void {
    this.buffer = [];
    this.storms.clear();
    this.writer = null;
    this.settings = { ...DEFAULTS };
    Object.assign(this.stats, {
      recorded: 0,
      written: 0,
      dropped: 0,
      suppressed: 0,
      writeFailures: 0,
    });
  }

  private async drain(): Promise<void> {
    while (this.writer && this.buffer.length > 0) {
      const batch = this.buffer.splice(0, this.settings.batchSize);
      try {
        await this.writer(batch);
        this.stats.written += batch.length;
      } catch (err) {
        this.stats.writeFailures++;
        // Plain console: going through Nest's Logger would record another event.
        console.error(
          `[monitor] could not write ${batch.length} event(s): ${(err as Error).message}`,
        );
        if (isConnectionError(err)) {
          // Database unreachable: keep the batch in front, retry on the next flush.
          this.buffer.unshift(...batch);
          if (this.buffer.length > this.settings.maxBuffer) this.evict();
          return;
        }
        // The data itself was refused: write row by row and drop only the bad rows,
        // so one poisoned event can never block the log.
        for (let i = 0; i < batch.length; i++) {
          try {
            await this.writer([batch[i]]);
            this.stats.written++;
          } catch (rowErr) {
            if (isConnectionError(rowErr)) {
              this.buffer.unshift(...batch.slice(i));
              return;
            }
            this.stats.dropped++;
          }
        }
      }
    }
  }

  private normalize(input: MonitorEventInput, now: number): MonitorEventInput {
    const isProblem = input.level !== 'INFO';
    return {
      ...input,
      source: clip(input.source, 40) ?? 'api',
      method: clip(input.method, 10),
      path: clip(input.path, 500),
      route: clip(input.route, 300),
      action: clip(input.action, 300),
      errorCode: clip(input.errorCode, 100),
      message: clip(input.message, 2_000),
      stack: clip(input.stack, 10_000),
      userAgent: clip(input.userAgent, 400),
      appVersion: clip(input.appVersion, 60),
      ip: clip(input.ip, 64),
      requestId: clip(input.requestId, 100),
      actorId: clip(input.actorId, 64),
      organizationId: clip(input.organizationId, 64),
      restaurantId: clip(input.restaurantId, 64),
      branchId: clip(input.branchId, 64),
      context: input.context ? (capJson(redact(input.context)) as Record<string, unknown>) : null,
      durationMs:
        typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
          ? Math.max(0, Math.round(input.durationMs))
          : null,
      fingerprint:
        input.fingerprint ??
        (isProblem
          ? makeFingerprint({
              source: input.source,
              kind: input.kind,
              errorCode: input.errorCode,
              route: input.route,
              message: input.message,
              stack: input.stack,
            })
          : null),
      createdAt: input.createdAt ?? new Date(now),
    };
  }

  /** false = drop (storm). Attaches the suppressed count to the next kept event. */
  private admitStorm(event: MonitorEventInput, now: number): boolean {
    const key = event.fingerprint as string;
    const w = this.storms.get(key);
    if (!w || now - w.windowStart >= 60_000) {
      if (w && w.suppressed > 0) {
        event.context = { ...(event.context ?? {}), suppressedRepeats: w.suppressed };
      }
      this.storms.set(key, { windowStart: now, count: 1, suppressed: 0 });
      if (this.storms.size > 5_000) this.pruneStorms(now);
      return true;
    }
    if (w.count < this.settings.perFingerprintPerMinute) {
      w.count++;
      return true;
    }
    w.suppressed++;
    this.stats.suppressed++;
    return false;
  }

  private pruneStorms(now: number): void {
    for (const [k, w] of this.storms) {
      if (now - w.windowStart >= 60_000) this.storms.delete(k);
    }
  }

  /** Over capacity: drop the oldest INFO event (else the oldest event). */
  private evict(): void {
    while (this.buffer.length > this.settings.maxBuffer) {
      const i = this.buffer.findIndex((e) => e.level === 'INFO');
      this.buffer.splice(i === -1 ? 0 : i, 1);
      this.stats.dropped++;
    }
  }
}

/** Database unreachable (retry later) vs. a row the database refused (drop it). */
export function isConnectionError(err: unknown): boolean {
  const e = err as { name?: string; code?: string; message?: string } | null;
  if (!e) return false;
  if (e.name === 'PrismaClientInitializationError' || e.name === 'PrismaClientRustPanicError')
    return true;
  if (e.code && ['P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(e.code)) return true;
  return /ECONNREFUSED|ECONNRESET|ETIMEDOUT|Can't reach database|Connection terminated|timed out fetching a new connection/i.test(
    e.message ?? '',
  );
}

/** The one recorder of this process. */
export const monitor = new MonitorRecorder();

/** Read MONITOR_* settings from the environment (used before Nest config exists). */
export function settingsFromEnv(env: NodeJS.ProcessEnv = process.env): Partial<MonitorSettings> {
  const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : d;
  };
  return {
    enabled: (env.MONITOR_ENABLED ?? 'true').toLowerCase() !== 'false',
    maxBuffer: num(env.MONITOR_MAX_BUFFER, DEFAULTS.maxBuffer),
    perFingerprintPerMinute: num(env.MONITOR_ERRORS_PER_MINUTE, DEFAULTS.perFingerprintPerMinute),
  };
}
