import { Injectable, NotFoundException } from '@nestjs/common';
import { MonitorEventKind, MonitorLevel, Prisma } from '@prisma/client';
import {
  normalizePagination,
  paginate,
  Paginated,
  toSkipTake,
} from '../../../../shared/application/pagination';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { MonitorService } from '../../../monitoring/application/monitor.service';
import {
  MonitorEventDetailResponse,
  MonitorEventRowResponse,
  MonitorEventsQuery,
  MonitorGroupResponse,
  MonitorSummaryQuery,
  MonitorSummaryResponse,
} from '../dto/monitoring.dto';

const LEVELS = Object.values(MonitorLevel);
const KINDS = Object.values(MonitorEventKind);
const PROBLEM_LEVELS: MonitorLevel[] = [MonitorLevel.WARN, MonitorLevel.ERROR, MonitorLevel.FATAL];
const ERROR_LEVELS: MonitorLevel[] = [MonitorLevel.ERROR, MonitorLevel.FATAL];
const HOUR_MS = 60 * 60 * 1000;
/** The steps shown before an event: same person (or device/IP) in this window. */
const TIMELINE_BEFORE_MS = 60 * 60 * 1000;
const TIMELINE_AFTER_MS = 5 * 60 * 1000;

const ROW_SELECT = {
  id: true,
  kind: true,
  level: true,
  source: true,
  requestId: true,
  method: true,
  path: true,
  route: true,
  statusCode: true,
  durationMs: true,
  action: true,
  errorCode: true,
  message: true,
  actorType: true,
  actorId: true,
  organizationId: true,
  restaurantId: true,
  branchId: true,
  fingerprint: true,
  appVersion: true,
  createdAt: true,
} satisfies Prisma.MonitorEventSelect;

type Row = Prisma.MonitorEventGetPayload<{ select: typeof ROW_SELECT }>;

/**
 * MONITOR-1 — Platform Admin → Monitoring reads. Cross-tenant by design (the
 * platform team supports every restaurant); guarded by `monitoring.view`.
 */
@Injectable()
export class PlatformMonitoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly monitorService: MonitorService,
  ) {}

  async list(q: MonitorEventsQuery): Promise<Paginated<MonitorEventRowResponse>> {
    const page = normalizePagination(q);
    const where = this.where(q);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.monitorEvent.findMany({
        where,
        select: ROW_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(page),
      }),
      this.prisma.monitorEvent.count({ where }),
    ]);
    return paginate(await this.withNames(rows), total, page);
  }

  async detail(id: string): Promise<MonitorEventDetailResponse> {
    const event = await this.prisma.monitorEvent.findUnique({ where: { id } });
    if (!event) {
      throw new NotFoundException({ code: 'MONITOR_EVENT_NOT_FOUND', message: 'Event not found.' });
    }

    // Everything recorded for the same request id (client report ↔ API request ↔ error).
    const related = event.requestId
      ? await this.prisma.monitorEvent.findMany({
          where: { requestId: event.requestId, id: { not: event.id } },
          select: ROW_SELECT,
          orderBy: { createdAt: 'asc' },
          take: 20,
        })
      : [];

    // What this person (or, when anonymous, this IP on this app) did around it.
    const who: Prisma.MonitorEventWhereInput | null = event.actorId
      ? { actorId: event.actorId }
      : event.ip
        ? { ip: event.ip, source: event.source }
        : null;
    const timeline = who
      ? await this.prisma.monitorEvent.findMany({
          where: {
            ...who,
            createdAt: {
              gte: new Date(event.createdAt.getTime() - TIMELINE_BEFORE_MS),
              lte: new Date(event.createdAt.getTime() + TIMELINE_AFTER_MS),
            },
          },
          select: ROW_SELECT,
          orderBy: { createdAt: 'desc' },
          take: 60,
        })
      : [];

    const group = event.fingerprint ? await this.groupStats(event.fingerprint) : null;
    const [named] = await this.withNames([event]);
    return {
      ...named,
      stack: event.stack,
      context: (event.context as Record<string, unknown> | null) ?? null,
      ip: event.ip,
      userAgent: event.userAgent,
      related: await this.withNames(related),
      timeline: (await this.withNames(timeline)).reverse(),
      group,
    };
  }

  async summary(q: MonitorSummaryQuery): Promise<MonitorSummaryResponse> {
    const hours = clampHours(q.hours);
    const since = new Date(Date.now() - hours * HOUR_MS);
    const base: Prisma.MonitorEventWhereInput = {
      createdAt: { gte: since },
      ...(q.organizationId ? { organizationId: q.organizationId } : {}),
      ...(q.source ? { source: q.source } : {}),
    };

    const [byLevel, byKind, bySource, byOrg, slowRoutes, hourly, groups, actions, crashes] =
      await Promise.all([
        this.prisma.monitorEvent.groupBy({ by: ['level'], where: base, _count: { _all: true } }),
        this.prisma.monitorEvent.groupBy({ by: ['kind'], where: base, _count: { _all: true } }),
        this.prisma.monitorEvent.groupBy({
          by: ['source', 'level'],
          where: base,
          _count: { _all: true },
        }),
        this.prisma.monitorEvent.groupBy({
          by: ['organizationId'],
          where: { ...base, level: { in: ERROR_LEVELS }, organizationId: { not: null } },
          _count: { _all: true },
          orderBy: { _count: { organizationId: 'desc' } },
          take: 10,
        }),
        this.prisma.monitorEvent.groupBy({
          by: ['method', 'route'],
          where: {
            ...base,
            kind: MonitorEventKind.REQUEST,
            route: { not: null },
            durationMs: { not: null },
          },
          _avg: { durationMs: true },
          _max: { durationMs: true },
          _count: { _all: true },
          orderBy: { _avg: { durationMs: 'desc' } },
          take: 10,
        }),
        this.hourly(since, q.organizationId, q.source),
        this.groups({ hours, organizationId: q.organizationId, source: q.source, limit: 15 }),
        this.prisma.monitorEvent.count({
          where: { ...base, kind: MonitorEventKind.REQUEST, level: MonitorLevel.INFO },
        }),
        this.prisma.monitorEvent.count({
          where: { ...base, kind: MonitorEventKind.CRASH },
        }),
      ]);

    const orgNames = await this.orgNames(byOrg.map((o) => o.organizationId as string));
    const sources = new Map<string, Record<string, number>>();
    for (const s of bySource) {
      const rec = sources.get(s.source) ?? {};
      rec[s.level] = s._count._all;
      sources.set(s.source, rec);
    }

    return {
      hours,
      since: since.toISOString(),
      totals: Object.fromEntries(
        LEVELS.map((l) => [l, byLevel.find((b) => b.level === l)?._count._all ?? 0]),
      ),
      byKind: Object.fromEntries(
        KINDS.map((k) => [k, byKind.find((b) => b.kind === k)?._count._all ?? 0]),
      ),
      userActions: actions,
      crashes,
      bySource: [...sources.entries()]
        .map(([source, levels]) => ({
          source,
          total: Object.values(levels).reduce((a, b) => a + b, 0),
          errors: (levels.ERROR ?? 0) + (levels.FATAL ?? 0),
          warnings: levels.WARN ?? 0,
        }))
        .sort((a, b) => b.errors - a.errors || b.total - a.total),
      topOrganizations: byOrg.map((o) => ({
        organizationId: o.organizationId as string,
        organizationName: orgNames.get(o.organizationId as string) ?? null,
        errors: o._count._all,
      })),
      slowRoutes: slowRoutes.map((r) => ({
        method: r.method,
        route: r.route,
        avgMs: Math.round(r._avg.durationMs ?? 0),
        maxMs: r._max.durationMs ?? 0,
        count: r._count._all,
      })),
      hourly,
      topErrors: groups,
      recorder: this.monitorService.status(),
    };
  }

  /** Repeating problems (same fingerprint), most frequent first. */
  async groups(opts: {
    hours?: number;
    organizationId?: string;
    source?: string;
    level?: string;
    limit?: number;
  }): Promise<MonitorGroupResponse[]> {
    const hours = clampHours(opts.hours);
    const since = new Date(Date.now() - hours * HOUR_MS);
    const levels = parseList(opts.level, LEVELS) as MonitorLevel[] | null;
    const grouped = await this.prisma.monitorEvent.groupBy({
      by: ['fingerprint'],
      where: {
        createdAt: { gte: since },
        fingerprint: { not: null },
        level: { in: levels ?? ERROR_LEVELS },
        ...(opts.organizationId ? { organizationId: opts.organizationId } : {}),
        ...(opts.source ? { source: opts.source } : {}),
      },
      _count: { _all: true },
      _max: { createdAt: true },
      _min: { createdAt: true },
      orderBy: { _count: { fingerprint: 'desc' } },
      take: Math.min(Math.max(opts.limit ?? 50, 1), 100),
    });
    if (grouped.length === 0) return [];

    const fps = grouped.map((g) => g.fingerprint as string);
    // Latest example of each group + how many distinct people/orgs hit it.
    // (DISTINCT ON in SQL — Prisma's `distinct` would load every row of a group.)
    const latestIds = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT DISTINCT ON (fingerprint) id
        FROM monitor_events
       WHERE fingerprint IN (${Prisma.join(fps)}) AND created_at >= ${since}
       ORDER BY fingerprint, created_at DESC`);
    const [samples, spread] = await Promise.all([
      this.prisma.monitorEvent.findMany({
        where: { id: { in: latestIds.map((r) => r.id) } },
        select: ROW_SELECT,
      }),
      this.prisma.$queryRaw<
        Array<{ fingerprint: string; actors: number; organizations: number }>
      >(Prisma.sql`
        SELECT fingerprint,
               COUNT(DISTINCT actor_id)::int        AS actors,
               COUNT(DISTINCT organization_id)::int AS organizations
          FROM monitor_events
         WHERE fingerprint IN (${Prisma.join(fps)}) AND created_at >= ${since}
         GROUP BY fingerprint`),
    ]);
    const sampleBy = new Map(samples.map((s) => [s.fingerprint as string, s]));
    const spreadBy = new Map(spread.map((s) => [s.fingerprint, s]));
    const named = new Map((await this.withNames(samples)).map((s) => [s.fingerprint as string, s]));

    return grouped.map((g) => {
      const fp = g.fingerprint as string;
      const s = sampleBy.get(fp);
      return {
        fingerprint: fp,
        count: g._count._all,
        firstSeen: (g._min.createdAt as Date).toISOString(),
        lastSeen: (g._max.createdAt as Date).toISOString(),
        affectedUsers: spreadBy.get(fp)?.actors ?? 0,
        affectedOrganizations: spreadBy.get(fp)?.organizations ?? 0,
        sample: s ? (named.get(fp) ?? null) : null,
      };
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private where(q: MonitorEventsQuery): Prisma.MonitorEventWhereInput {
    const and: Prisma.MonitorEventWhereInput[] = [];
    const levels = parseList(q.level, LEVELS);
    if (levels) and.push({ level: { in: levels as MonitorLevel[] } });
    if (q.problemsOnly) and.push({ level: { in: PROBLEM_LEVELS } });
    const kinds = parseList(q.kind, KINDS);
    if (kinds) and.push({ kind: { in: kinds as MonitorEventKind[] } });
    if (q.source)
      and.push({
        source: {
          in: q.source
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
    if (q.organizationId) and.push({ organizationId: q.organizationId });
    if (q.restaurantId) and.push({ restaurantId: q.restaurantId });
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.actorId) and.push({ actorId: q.actorId });
    if (q.actorType) and.push({ actorType: q.actorType });
    if (q.requestId) and.push({ requestId: q.requestId.trim() });
    if (q.fingerprint) and.push({ fingerprint: q.fingerprint });
    if (q.statusMin) and.push({ statusCode: { gte: q.statusMin } });
    if (q.from || q.to) {
      and.push({
        createdAt: {
          ...(q.from ? { gte: new Date(q.from) } : {}),
          ...(q.to ? { lte: new Date(q.to) } : {}),
        },
      });
    }
    const term = q.q?.trim();
    if (term && ID_LIKE.test(term)) {
      // A pasted request id / event id: exact, indexed lookup (no text scan).
      and.push({ OR: [{ requestId: term }, { id: term }] });
    } else if (term) {
      // Free text needs a time window, or it would scan the whole retention period.
      if (!q.from && !q.requestId && !q.fingerprint && !q.actorId) {
        and.push({ createdAt: { gte: new Date(Date.now() - MAX_AGGREGATE_HOURS * HOUR_MS) } });
      }
      and.push({
        OR: [
          { message: { contains: term, mode: 'insensitive' } },
          { path: { contains: term, mode: 'insensitive' } },
          { action: { contains: term, mode: 'insensitive' } },
          { errorCode: { contains: term, mode: 'insensitive' } },
        ],
      });
    }
    return and.length ? { AND: and } : {};
  }

  private async hourly(since: Date, organizationId?: string, source?: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{ bucket: Date; level: MonitorLevel; n: number }>
    >(
      Prisma.sql`
        SELECT date_trunc('hour', created_at) AS bucket, level, COUNT(*)::int AS n
          FROM monitor_events
         WHERE created_at >= ${since}
           ${organizationId ? Prisma.sql`AND organization_id = ${organizationId}` : Prisma.empty}
           ${source ? Prisma.sql`AND source = ${source}` : Prisma.empty}
         GROUP BY 1, 2
         ORDER BY 1`,
    );
    const buckets = new Map<string, { hour: string; info: number; warn: number; error: number }>();
    for (const r of rows) {
      const hour = new Date(r.bucket).toISOString();
      const b = buckets.get(hour) ?? { hour, info: 0, warn: 0, error: 0 };
      if (r.level === 'INFO') b.info += r.n;
      else if (r.level === 'WARN') b.warn += r.n;
      else b.error += r.n;
      buckets.set(hour, b);
    }
    return [...buckets.values()];
  }

  private async groupStats(fingerprint: string) {
    const now = Date.now();
    const [day, week, agg] = await Promise.all([
      this.prisma.monitorEvent.count({
        where: { fingerprint, createdAt: { gte: new Date(now - 24 * HOUR_MS) } },
      }),
      this.prisma.monitorEvent.count({
        where: { fingerprint, createdAt: { gte: new Date(now - 7 * 24 * HOUR_MS) } },
      }),
      this.prisma.monitorEvent.aggregate({
        where: { fingerprint },
        _min: { createdAt: true },
        _max: { createdAt: true },
        _count: { _all: true },
      }),
    ]);
    return {
      fingerprint,
      last24h: day,
      last7d: week,
      total: agg._count._all,
      firstSeen: agg._min.createdAt?.toISOString() ?? null,
      lastSeen: agg._max.createdAt?.toISOString() ?? null,
    };
  }

  /** Attach organization / restaurant / branch / person names (batched lookups). */
  private async withNames(rows: Row[]): Promise<MonitorEventRowResponse[]> {
    if (rows.length === 0) return [];
    const ids = (pick: (r: Row) => string | null) => [
      ...new Set(rows.map(pick).filter((v): v is string => !!v)),
    ];
    const staffIds = ids((r) => (r.actorType === 'STAFF' ? r.actorId : null));
    const platformIds = ids((r) => (r.actorType === 'PLATFORM' ? r.actorId : null));
    const consumerIds = ids((r) => (r.actorType === 'CONSUMER' ? r.actorId : null));
    const [orgs, restaurants, branches, staff, platformUsers, consumers] = await Promise.all([
      this.orgNames(ids((r) => r.organizationId)),
      this.nameMap(
        this.prisma.restaurant.findMany({
          where: { id: { in: ids((r) => r.restaurantId) } },
          select: { id: true, name: true },
        }),
      ),
      this.nameMap(
        this.prisma.branch.findMany({
          where: { id: { in: ids((r) => r.branchId) } },
          select: { id: true, name: true },
        }),
      ),
      staffIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: staffIds } },
            select: { id: true, fullName: true, email: true },
          })
        : Promise.resolve([]),
      platformIds.length
        ? this.prisma.platformUser.findMany({
            where: { id: { in: platformIds } },
            select: { id: true, fullName: true, email: true },
          })
        : Promise.resolve([]),
      consumerIds.length
        ? this.prisma.customerAccount.findMany({
            where: { id: { in: consumerIds } },
            select: { id: true, name: true, email: true, phone: true },
          })
        : Promise.resolve([]),
    ]);
    const people = new Map<string, { name: string | null; email: string | null }>();
    for (const u of staff) people.set(`STAFF:${u.id}`, { name: u.fullName, email: u.email });
    for (const u of platformUsers)
      people.set(`PLATFORM:${u.id}`, { name: u.fullName, email: u.email });
    for (const c of consumers)
      people.set(`CONSUMER:${c.id}`, { name: c.name ?? c.phone ?? null, email: c.email });

    return rows.map((r) => {
      const person = r.actorId ? people.get(`${r.actorType}:${r.actorId}`) : undefined;
      return {
        id: r.id,
        kind: r.kind,
        level: r.level,
        source: r.source,
        requestId: r.requestId,
        method: r.method,
        path: r.path,
        route: r.route,
        statusCode: r.statusCode,
        durationMs: r.durationMs,
        action: r.action,
        errorCode: r.errorCode,
        message: r.message,
        actorType: r.actorType,
        actorId: r.actorId,
        actorName: person?.name ?? null,
        actorEmail: person?.email ?? null,
        organizationId: r.organizationId,
        organizationName: r.organizationId ? (orgs.get(r.organizationId) ?? null) : null,
        restaurantId: r.restaurantId,
        restaurantName: r.restaurantId ? (restaurants.get(r.restaurantId) ?? null) : null,
        branchId: r.branchId,
        branchName: r.branchId ? (branches.get(r.branchId) ?? null) : null,
        fingerprint: r.fingerprint,
        appVersion: r.appVersion,
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  private orgNames(ids: string[]): Promise<Map<string, string>> {
    return this.nameMap(
      this.prisma.organization.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true },
      }),
    );
  }

  private async nameMap(
    q: Promise<Array<{ id: string; name: string }>>,
  ): Promise<Map<string, string>> {
    return new Map((await q).map((r) => [r.id, r.name]));
  }
}

/** Aggregates (summary / groups) look back at most 7 days — they scan the window. */
const MAX_AGGREGATE_HOURS = 24 * 7;
function clampHours(h: number | undefined): number {
  const n = Math.trunc(Number(h) || 24);
  return Math.min(Math.max(n, 1), MAX_AGGREGATE_HOURS);
}

/** A pasted request id (uuid) or event id (cuid) — matched exactly, via indexes. */
const ID_LIKE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|c[a-z0-9]{20,32})$/i;

function parseList(raw: string | undefined, allowed: readonly string[]): string[] | null {
  if (!raw) return null;
  const values = raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => allowed.includes(s));
  return values.length ? values : null;
}
