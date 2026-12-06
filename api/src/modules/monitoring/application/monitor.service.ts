import {
  BeforeApplicationShutdown,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MonitorEventKind, MonitorLevel, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import { MonitorEventInput } from './monitor-event';
import { monitor } from './monitor-recorder';

const FLUSH_EVERY_MS = 2_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The app's name in the monitoring log: the cloud API or a branch hub. */
export function apiSource(): string {
  return process.env.APP_MODE === 'EDGE' ? 'edge-hub' : 'api';
}

/**
 * MONITOR-1 — connects the process-wide recorder to the database: writes the
 * buffered events every 2 s (createMany, batched), flushes on shutdown, records
 * API start/stop, and prunes old rows once a day:
 *  - INFO/WARN after MONITOR_RETENTION_DAYS (default 30)
 *  - ERROR/FATAL after MONITOR_ERROR_RETENTION_DAYS (default 90)
 */
@Injectable()
export class MonitorService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(MonitorService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    monitor.setWriter((events) => this.write(events));
    this.timer = setInterval(() => void monitor.flush(), FLUSH_EVERY_MS);
    this.timer.unref?.();
    monitor.record({
      kind: 'SYSTEM',
      level: 'INFO',
      source: apiSource(),
      action: 'API started',
      message: `API started (pid ${process.pid}, node ${process.version})`,
      actorType: 'SYSTEM',
      appVersion: process.env.APP_VERSION ?? process.env.IMAGE_TAG ?? null,
    });
  }

  /** Runs before Prisma disconnects (onModuleDestroy), so the last events still land. */
  async beforeApplicationShutdown(signal?: string): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    monitor.record({
      kind: 'SYSTEM',
      level: 'INFO',
      source: apiSource(),
      action: 'API stopped',
      message: `API stopping${signal ? ` (${signal})` : ''}`,
      actorType: 'SYSTEM',
    });
    await monitor.flush();
    monitor.setWriter(null);
  }

  /** Recorder stats + buffer size (for the platform summary). */
  status() {
    return { ...monitor.stats, pending: monitor.pending, enabled: monitor.isEnabled };
  }

  @Cron('17 3 * * *')
  async prune(now = new Date()): Promise<{ deleted: number }> {
    try {
      const days = (name: string, d: number) => {
        const n = Number(process.env[name]);
        return Number.isFinite(n) && n > 0 ? n : d;
      };
      const infoCutoff = new Date(now.getTime() - days('MONITOR_RETENTION_DAYS', 30) * DAY_MS);
      const errorCutoff = new Date(
        now.getTime() - days('MONITOR_ERROR_RETENTION_DAYS', 90) * DAY_MS,
      );
      // Small batches (short locks, no giant transaction next to POS traffic).
      // SKIP LOCKED lets several API replicas run this at once without blocking.
      const deleted =
        (await this.deleteInBatches(
          Prisma.sql`created_at < ${infoCutoff} AND level IN ('INFO', 'WARN')`,
        )) + (await this.deleteInBatches(Prisma.sql`created_at < ${errorCutoff}`));
      if (deleted > 0) this.logger.log(`Pruned ${deleted} old monitoring event(s).`);
      return { deleted };
    } catch (err) {
      this.logger.error(`Monitoring prune failed: ${(err as Error).message}`, (err as Error).stack);
      return { deleted: 0 };
    }
  }

  private async deleteInBatches(
    where: Prisma.Sql,
    batch = 5_000,
    maxBatches = 2_000,
  ): Promise<number> {
    let total = 0;
    for (let i = 0; i < maxBatches; i++) {
      const n = await this.prisma.$executeRaw`
        DELETE FROM monitor_events WHERE id IN (
          SELECT id FROM monitor_events WHERE ${where} LIMIT ${batch} FOR UPDATE SKIP LOCKED
        )`;
      total += n;
      if (n < batch) break;
    }
    return total;
  }

  private async write(events: MonitorEventInput[]): Promise<void> {
    await this.prisma.monitorEvent.createMany({
      data: events.map((e) => ({
        kind: e.kind as MonitorEventKind,
        level: e.level as MonitorLevel,
        source: e.source,
        requestId: e.requestId ?? null,
        method: e.method ?? null,
        path: e.path ?? null,
        route: e.route ?? null,
        statusCode: e.statusCode ?? null,
        durationMs: e.durationMs ?? null,
        action: e.action ?? null,
        errorCode: e.errorCode ?? null,
        message: e.message ?? null,
        stack: e.stack ?? null,
        context: (e.context ?? undefined) as Prisma.InputJsonValue | undefined,
        actorType: e.actorType ?? null,
        actorId: e.actorId ?? null,
        organizationId: e.organizationId ?? null,
        restaurantId: e.restaurantId ?? null,
        branchId: e.branchId ?? null,
        ip: e.ip ?? null,
        userAgent: e.userAgent ?? null,
        appVersion: e.appVersion ?? null,
        fingerprint: e.fingerprint ?? null,
        createdAt: e.createdAt ?? new Date(),
      })),
    });
  }
}
