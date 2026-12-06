"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useMemo, useState } from "react";
import { useOrganizationsControllerList } from "@/api/generated/endpoints/platform-organizations/platform-organizations";
import type { OrganizationSummaryResponse } from "@/api/generated/model";
import { PageHeader } from "@/components/layout/app-shell";
import { EventRow, HourlyBars, LevelBadge, SourceTag } from "@/components/monitoring/monitor-bits";
import { Pagination } from "@/components/ui/pagination";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { getErrorMessage } from "@/lib/errors";
import { toList } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";
import {
  describeEvent,
  formatMs,
  MONITOR_SOURCES,
  SOURCE_LABEL,
  timeAgo,
  useMonitorEvents,
  useMonitorGroups,
  useMonitorSummary,
  type MonitorFilters,
  type MonitorGroup,
} from "@/lib/monitoring-api";

const PAGE_SIZE = 50;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "errors", label: "Error groups" },
  { id: "events", label: "All events" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const PERIODS = [
  { hours: 1, label: "Last hour" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 24 * 7, label: "Last 7 days" },
];

export default function MonitoringPage() {
  return (
    <Suspense fallback={null}>
      <Monitoring />
    </Suspense>
  );
}

/**
 * MONITOR-1 — Platform Admin → Monitoring. Filters live in the URL so a link
 * ("this restaurant's errors today", "request id X") can be shared with the team.
 */
function Monitoring() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = (TABS.find((t) => t.id === sp.get("tab"))?.id ?? "overview") as Tab;
  // The API looks back at most 7 days (168 h); clamp links from older versions.
  const hours = Math.min(Math.max(Number(sp.get("hours")) || 24, 1), 168);
  const organizationId = sp.get("organizationId") ?? "";
  const source = sp.get("source") ?? "";

  const setParams = useCallback(
    (patch: Record<string, string | number | null>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [router, pathname, sp],
  );

  // The organization list needs organizations.view; a monitoring-only member
  // filters from an event ("Open organization" / org links) instead.
  const canListOrgs = can(
    useAuthStore((st) => st.platformUser),
    "organizations.view",
  );
  const orgsQuery = useOrganizationsControllerList(
    { page: 1, limit: 100 },
    { query: { enabled: canListOrgs } },
  );
  const orgs = useMemo(
    () => toList<OrganizationSummaryResponse>(orgsQuery.data).items,
    [orgsQuery.data],
  );

  return (
    <div>
      <PageHeader
        title="Monitoring"
        description="Every user action, failed or slow request, server error, crash and app error, across all restaurants. Ask a user for the request ID shown on their error and paste it in All events."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border border-gray-200 bg-white p-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams({ tab: t.id === "overview" ? null : t.id, page: null })}
              className={`rounded px-3 py-1.5 text-sm font-medium ${
                tab === t.id ? "bg-brand-50 text-brand-700" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Select
          value={String(hours)}
          onChange={(e) =>
            setParams({ hours: e.target.value === "24" ? null : e.target.value, page: null })
          }
          className="max-w-[160px]"
        >
          {PERIODS.map((p) => (
            <option key={p.hours} value={p.hours}>
              {p.label}
            </option>
          ))}
        </Select>
        {canListOrgs ? (
          <Select
            value={organizationId}
            onChange={(e) => setParams({ organizationId: e.target.value, page: null })}
            className="max-w-[220px]"
          >
            <option value="">All organizations</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Select
          value={source}
          onChange={(e) => setParams({ source: e.target.value, page: null })}
          className="max-w-[180px]"
        >
          <option value="">All apps</option>
          {MONITOR_SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABEL[s]}
            </option>
          ))}
        </Select>
      </div>

      {tab === "overview" ? (
        <Overview
          hours={hours}
          organizationId={organizationId}
          source={source}
          setParams={setParams}
        />
      ) : tab === "errors" ? (
        <ErrorGroups
          hours={hours}
          organizationId={organizationId}
          source={source}
          setParams={setParams}
        />
      ) : (
        <Events
          hours={hours}
          organizationId={organizationId}
          source={source}
          setParams={setParams}
          sp={sp}
        />
      )}
    </div>
  );
}

type SetParams = (patch: Record<string, string | number | null>) => void;

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-gray-500">{label}</p>
        <p className={`mt-1 text-2xl font-semibold ${tone ?? "text-gray-900"}`}>{value}</p>
      </CardBody>
    </Card>
  );
}

function Overview({
  hours,
  organizationId,
  source,
  setParams,
}: {
  hours: number;
  organizationId: string;
  source: string;
  setParams: SetParams;
}) {
  const { data, isLoading, isError, error, refetch } = useMonitorSummary({
    hours,
    organizationId: organizationId || undefined,
    source: source || undefined,
  });

  if (isError) {
    return (
      <Card>
        <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
      </Card>
    );
  }
  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardBody>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-7 w-16" />
            </CardBody>
          </Card>
        ))}
      </div>
    );
  }

  const errors = (data.totals.ERROR ?? 0) + (data.totals.FATAL ?? 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Errors" value={errors} tone={errors ? "text-red-700" : undefined} />
        <Stat
          label="Crashes"
          value={data.crashes}
          tone={data.crashes ? "text-red-700" : undefined}
        />
        <Stat label="Warnings" value={data.totals.WARN ?? 0} />
        <Stat label="User actions" value={data.userActions} />
      </div>

      <Card>
        <CardHeader title="Activity per hour" />
        <CardBody>
          <HourlyBars data={data.hourly} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Top errors"
          action={
            <Button variant="ghost" size="sm" onClick={() => setParams({ tab: "errors" })}>
              All error groups →
            </Button>
          }
        />
        <GroupTable groups={data.topErrors} setParams={setParams} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="By app" />
          <Table>
            <THead>
              <TR>
                <TH>App</TH>
                <TH>Errors</TH>
                <TH>Warnings</TH>
                <TH>Events</TH>
              </TR>
            </THead>
            <TBody>
              {data.bySource.map((s) => (
                <TR key={s.source} onClick={() => setParams({ tab: "events", source: s.source })}>
                  <TD>
                    <SourceTag source={s.source} />
                  </TD>
                  <TD className={s.errors ? "font-medium text-red-700" : ""}>{s.errors}</TD>
                  <TD>{s.warnings}</TD>
                  <TD>{s.total}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {data.bySource.length === 0 ? <EmptyState title="Nothing recorded yet" /> : null}
        </Card>

        <Card>
          <CardHeader title="Organizations with the most errors" />
          <Table>
            <THead>
              <TR>
                <TH>Organization</TH>
                <TH>Errors</TH>
              </TR>
            </THead>
            <TBody>
              {data.topOrganizations.map((o) => (
                <TR
                  key={o.organizationId}
                  onClick={() =>
                    setParams({
                      tab: "events",
                      organizationId: o.organizationId,
                      level: "ERROR,FATAL",
                    })
                  }
                >
                  <TD>{o.organizationName ?? o.organizationId}</TD>
                  <TD className="font-medium text-red-700">{o.errors}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {data.topOrganizations.length === 0 ? (
            <EmptyState title="No organization had errors" />
          ) : null}
        </Card>
      </div>

      <Card>
        <CardHeader title="Slowest endpoints" />
        <Table>
          <THead>
            <TR>
              <TH>Endpoint</TH>
              <TH>Average</TH>
              <TH>Slowest</TH>
              <TH>Calls</TH>
            </TR>
          </THead>
          <TBody>
            {data.slowRoutes.map((r) => (
              <TR key={`${r.method} ${r.route}`}>
                <TD className="font-mono text-xs">
                  {r.method} {r.route}
                </TD>
                <TD>{formatMs(r.avgMs)}</TD>
                <TD>{formatMs(r.maxMs)}</TD>
                <TD>{r.count}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data.slowRoutes.length === 0 ? <EmptyState title="No timing data yet" /> : null}
      </Card>

      <p className="text-xs text-gray-400">
        This API instance: {String(data.recorder.written ?? 0)} written,{" "}
        {String(data.recorder.pending ?? 0)} waiting, {String(data.recorder.suppressed ?? 0)}{" "}
        repeats suppressed, {String(data.recorder.dropped ?? 0)} dropped since it started. Branch
        hubs keep their own log locally.
      </p>
    </div>
  );
}

function GroupTable({ groups, setParams }: { groups: MonitorGroup[]; setParams: SetParams }) {
  if (groups.length === 0) {
    return <EmptyState title="No errors in this period" description="Nice." />;
  }
  return (
    <Table>
      <THead>
        <TR>
          <TH>Error</TH>
          <TH>Count</TH>
          <TH>Users</TH>
          <TH>Orgs</TH>
          <TH>Last seen</TH>
        </TR>
      </THead>
      <TBody>
        {groups.map((g) => (
          <TR
            key={g.fingerprint}
            onClick={() =>
              setParams({ tab: "events", fingerprint: g.fingerprint, level: null, page: null })
            }
          >
            <TD className="max-w-[520px]">
              {g.sample ? (
                <>
                  <div className="flex items-center gap-1">
                    <LevelBadge level={g.sample.level} />
                    <SourceTag source={g.sample.source} />
                    <span className="truncate font-mono text-xs text-gray-800">
                      {describeEvent(g.sample)}
                    </span>
                  </div>
                  <div className="truncate text-xs text-gray-500">
                    {g.sample.errorCode ? `${g.sample.errorCode}: ` : ""}
                    {g.sample.message}
                  </div>
                </>
              ) : (
                g.fingerprint
              )}
            </TD>
            <TD className="font-medium">{g.count}</TD>
            <TD>{g.affectedUsers}</TD>
            <TD>{g.affectedOrganizations}</TD>
            <TD className="whitespace-nowrap text-xs text-gray-500">{timeAgo(g.lastSeen)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

function ErrorGroups({
  hours,
  organizationId,
  source,
  setParams,
}: {
  hours: number;
  organizationId: string;
  source: string;
  setParams: SetParams;
}) {
  const [includeWarnings, setIncludeWarnings] = useState(false);
  const { data, isLoading, isError, error, refetch } = useMonitorGroups({
    hours,
    organizationId: organizationId || undefined,
    source: source || undefined,
    level: includeWarnings ? "WARN,ERROR,FATAL" : "ERROR,FATAL",
  });
  return (
    <Card>
      <CardHeader
        title="Repeating problems"
        action={
          <label className="flex items-center gap-2 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={includeWarnings}
              onChange={(e) => setIncludeWarnings(e.target.checked)}
            />
            Include warnings
          </label>
        }
      />
      {isError ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Table>
          <TableSkeleton rows={6} cols={5} />
        </Table>
      ) : (
        <GroupTable groups={data ?? []} setParams={setParams} />
      )}
    </Card>
  );
}

function Events({
  hours,
  organizationId,
  source,
  setParams,
  sp,
}: {
  hours: number;
  organizationId: string;
  source: string;
  setParams: SetParams;
  sp: URLSearchParams;
}) {
  const router = useRouter();
  const page = Number(sp.get("page")) || 1;
  const level = sp.get("level") ?? "";
  const kind = sp.get("kind") ?? "";
  const fingerprint = sp.get("fingerprint") ?? "";
  const actorId = sp.get("actorId") ?? "";
  const problemsOnly = sp.get("problems") === "1";
  const [searchInput, setSearchInput] = useState(sp.get("q") ?? "");
  const [live, setLive] = useState(false);
  const q = useDebounce(searchInput, 400);
  // A pasted request id should search the whole retention window, not just the period.
  const looksLikeId = /^[0-9a-f-]{20,}$|^c[a-z0-9]{20,}$/i.test(q.trim());
  // Anchored when the filters change (not every render, which would refetch forever).
  const fromIso = useMemo(
    () =>
      looksLikeId || fingerprint || actorId
        ? undefined
        : new Date(Date.now() - hours * 3600_000).toISOString(),
    [hours, looksLikeId, fingerprint, actorId],
  );

  const filters: MonitorFilters = {
    page,
    limit: PAGE_SIZE,
    level: level || undefined,
    kind: kind || undefined,
    source: source || undefined,
    organizationId: organizationId || undefined,
    fingerprint: fingerprint || undefined,
    actorId: actorId || undefined,
    problemsOnly,
    q: q.trim() || undefined,
    from: fromIso,
  };
  const { data, isLoading, isFetching, isError, error, refetch } = useMonitorEvents(filters, {
    live,
  });
  const items = data?.items ?? [];

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
        <Input
          placeholder="Search message, URL, error code — or paste a request ID"
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            setParams({ q: e.target.value, page: null });
          }}
          className="max-w-sm"
        />
        <Select
          value={level}
          onChange={(e) => setParams({ level: e.target.value, page: null })}
          className="max-w-[160px]"
        >
          <option value="">All levels</option>
          <option value="ERROR,FATAL">Errors</option>
          <option value="WARN">Warnings</option>
          <option value="INFO">Info</option>
        </Select>
        <Select
          value={kind}
          onChange={(e) => setParams({ kind: e.target.value, page: null })}
          className="max-w-[170px]"
        >
          <option value="">All kinds</option>
          <option value="REQUEST">API requests</option>
          <option value="CLIENT">App errors</option>
          <option value="CRASH">Crashes</option>
          <option value="LOG,JOB">Background / logs</option>
          <option value="SYSTEM">Start / stop</option>
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={problemsOnly}
            onChange={(e) => setParams({ problems: e.target.checked ? "1" : null, page: null })}
          />
          Problems only
        </label>
        <label className="flex items-center gap-1.5 text-xs text-gray-600">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
          Live (10 s)
        </label>
        {fingerprint || actorId ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setParams({ fingerprint: null, actorId: null, page: null })}
          >
            {fingerprint ? "Showing one error group" : "Showing one person"} ✕
          </Button>
        ) : null}
        {isFetching && !isLoading ? <span className="text-xs text-gray-400">Updating…</span> : null}
      </div>

      <Table>
        <THead>
          <TR>
            <TH>Time</TH>
            <TH>Level</TH>
            <TH>What</TH>
            <TH>Status</TH>
            <TH>Took</TH>
            <TH>Who / where</TH>
          </TR>
        </THead>
        {isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : (
          <TBody>
            {items.map((e) => (
              <EventRow key={e.id} e={e} onOpen={(id) => router.push(`/monitoring/events/${id}`)} />
            ))}
          </TBody>
        )}
      </Table>

      {isError ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
      ) : !isLoading && items.length === 0 ? (
        <EmptyState
          title="No events match"
          description="Write actions, failures, slow requests and app errors appear here within a few seconds."
        />
      ) : null}

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        itemCount={items.length}
        meta={data?.pagination}
        onPageChange={(p) => setParams({ page: p === 1 ? null : p })}
      />
    </Card>
  );
}
