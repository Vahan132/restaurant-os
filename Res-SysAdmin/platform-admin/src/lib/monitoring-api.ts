import { keepPreviousData, useQuery } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";
import type { Pagination } from "@/lib/format";

/** MONITOR-1 — hand-written hooks for Platform Admin → Monitoring (not in orval yet). */

export type MonitorLevel = "INFO" | "WARN" | "ERROR" | "FATAL";
export type MonitorKind = "REQUEST" | "CLIENT" | "LOG" | "JOB" | "CRASH" | "SYSTEM";

export interface MonitorEvent {
  id: string;
  kind: MonitorKind;
  level: MonitorLevel;
  source: string;
  requestId: string | null;
  method: string | null;
  path: string | null;
  route: string | null;
  statusCode: number | null;
  durationMs: number | null;
  action: string | null;
  errorCode: string | null;
  message: string | null;
  actorType: string | null;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  organizationId: string | null;
  organizationName: string | null;
  restaurantId: string | null;
  restaurantName: string | null;
  branchId: string | null;
  branchName: string | null;
  fingerprint: string | null;
  appVersion: string | null;
  createdAt: string;
}

export interface MonitorGroup {
  fingerprint: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  affectedUsers: number;
  affectedOrganizations: number;
  sample: MonitorEvent | null;
}

export interface MonitorEventDetail extends MonitorEvent {
  stack: string | null;
  context: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  related: MonitorEvent[];
  timeline: MonitorEvent[];
  group: {
    fingerprint: string;
    last24h: number;
    last7d: number;
    total: number;
    firstSeen: string | null;
    lastSeen: string | null;
  } | null;
}

export interface MonitorSummary {
  hours: number;
  since: string;
  totals: Record<MonitorLevel, number>;
  byKind: Record<MonitorKind, number>;
  userActions: number;
  crashes: number;
  bySource: Array<{ source: string; total: number; errors: number; warnings: number }>;
  topOrganizations: Array<{
    organizationId: string;
    organizationName: string | null;
    errors: number;
  }>;
  slowRoutes: Array<{
    method: string | null;
    route: string | null;
    avgMs: number;
    maxMs: number;
    count: number;
  }>;
  hourly: Array<{ hour: string; info: number; warn: number; error: number }>;
  topErrors: MonitorGroup[];
  recorder: Record<string, number | boolean>;
}

export interface MonitorFilters {
  page?: number;
  limit?: number;
  level?: string;
  problemsOnly?: boolean;
  kind?: string;
  source?: string;
  organizationId?: string;
  restaurantId?: string;
  actorId?: string;
  requestId?: string;
  fingerprint?: string;
  q?: string;
  from?: string;
  to?: string;
}

const KEY = ["platform", "monitoring"] as const;

/** Drop empty values so the URL stays clean. */
function params<T extends object>(f: T): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    out[k] = v as string | number | boolean;
  }
  return out;
}

export function useMonitorSummary(opts: {
  hours: number;
  organizationId?: string;
  source?: string;
}) {
  return useQuery({
    queryKey: [...KEY, "summary", opts],
    queryFn: () =>
      customInstance<MonitorSummary>({
        url: "/platform/monitoring/summary",
        method: "GET",
        params: params(opts),
      }),
    refetchInterval: 60_000,
  });
}

export function useMonitorEvents(filters: MonitorFilters, opts: { live?: boolean } = {}) {
  return useQuery({
    queryKey: [...KEY, "events", filters],
    queryFn: async () => {
      const body = await customInstance<unknown>({
        url: "/platform/monitoring/events",
        method: "GET",
        params: params(filters),
      });
      const rec = body as {
        items?: MonitorEvent[];
        data?: MonitorEvent[];
        pagination?: Pagination;
      };
      const items = Array.isArray(body) ? (body as MonitorEvent[]) : (rec.items ?? rec.data ?? []);
      return { items, pagination: rec.pagination };
    },
    placeholderData: keepPreviousData,
    refetchInterval: opts.live ? 10_000 : false,
  });
}

export function useMonitorEvent(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "event", id],
    queryFn: () =>
      customInstance<MonitorEventDetail>({
        url: `/platform/monitoring/events/${id}`,
        method: "GET",
      }),
    enabled: !!id,
  });
}

export function useMonitorGroups(opts: {
  hours: number;
  organizationId?: string;
  source?: string;
  level?: string;
}) {
  return useQuery({
    queryKey: [...KEY, "groups", opts],
    queryFn: async () => {
      const body = await customInstance<unknown>({
        url: "/platform/monitoring/groups",
        method: "GET",
        params: params({ ...opts, limit: 100 }),
      });
      if (Array.isArray(body)) return body as MonitorGroup[];
      const rec = body as { items?: MonitorGroup[]; data?: MonitorGroup[] };
      return rec.items ?? rec.data ?? [];
    },
  });
}

export const MONITOR_SOURCES = [
  "api",
  "edge-hub",
  "admin",
  "pos",
  "kds",
  "customer",
  "website",
  "platform-admin",
  "staff-app",
  "customer-app",
] as const;

export const SOURCE_LABEL: Record<string, string> = {
  api: "API (cloud)",
  "edge-hub": "Branch hub",
  admin: "Restaurant admin",
  pos: "POS",
  kds: "Kitchen display",
  customer: "QR menu",
  website: "Website",
  "platform-admin": "Platform admin",
  "staff-app": "Staff app",
  "customer-app": "Customer app",
};

export const LEVEL_CLASS: Record<string, string> = {
  INFO: "bg-gray-100 text-gray-700",
  WARN: "bg-yellow-100 text-yellow-800",
  ERROR: "bg-red-100 text-red-800",
  FATAL: "bg-red-600 text-white",
};

export function describeEvent(e: MonitorEvent): string {
  return e.action ?? e.path ?? e.kind;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
}

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.max(s, 0)}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
