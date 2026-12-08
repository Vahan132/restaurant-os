"use client";

import Link from "next/link";
import { TD, TR } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import {
  describeEvent,
  formatMs,
  LEVEL_CLASS,
  SOURCE_LABEL,
  type MonitorEvent,
} from "@/lib/monitoring-api";

/** MONITOR-1 — small shared pieces of the Monitoring pages. */

export function LevelBadge({ level }: { level: string }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${LEVEL_CLASS[level] ?? LEVEL_CLASS.INFO}`}
    >
      {level}
    </span>
  );
}

export function SourceTag({ source }: { source: string }) {
  return (
    <span className="inline-flex items-center rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] text-gray-600">
      {SOURCE_LABEL[source] ?? source}
    </span>
  );
}

export function StatusCode({ code }: { code: number | null }) {
  if (code === null) return <span className="text-gray-300">—</span>;
  const tone = code >= 500 ? "text-red-700" : code >= 400 ? "text-yellow-700" : "text-green-700";
  return <span className={`font-mono text-xs ${tone}`}>{code}</span>;
}

/** Who + where, on one or two lines. */
export function ActorCell({ e }: { e: MonitorEvent }) {
  const who =
    e.actorName ??
    e.actorEmail ??
    (e.actorType === "ANONYMOUS" || !e.actorType
      ? "Anonymous"
      : `${titleType(e.actorType)} ${e.actorId?.slice(-6) ?? ""}`);
  const where = [
    e.organizationName,
    e.restaurantName !== e.organizationName ? e.restaurantName : null,
    e.branchName,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="min-w-0">
      <div className="truncate text-gray-900">
        {who}
        {e.actorType && e.actorType !== "ANONYMOUS" && e.actorType !== "SYSTEM" ? (
          <span className="ml-1 text-[11px] text-gray-400">{titleType(e.actorType)}</span>
        ) : null}
      </div>
      {where ? <div className="truncate text-xs text-gray-500">{where}</div> : null}
    </div>
  );
}

function titleType(t: string): string {
  return t === "PLATFORM" ? "Platform admin" : t.charAt(0) + t.slice(1).toLowerCase();
}

/** One row of the events table. */
export function EventRow({ e, onOpen }: { e: MonitorEvent; onOpen: (id: string) => void }) {
  return (
    <TR onClick={() => onOpen(e.id)}>
      <TD className="whitespace-nowrap text-xs text-gray-500">{formatDateTime(e.createdAt)}</TD>
      <TD>
        <div className="flex flex-wrap items-center gap-1">
          <LevelBadge level={e.level} />
          <SourceTag source={e.source} />
        </div>
      </TD>
      <TD className="max-w-[420px]">
        <div className="truncate font-mono text-xs text-gray-800">{describeEvent(e)}</div>
        {e.message ? <div className="truncate text-xs text-gray-500">{e.message}</div> : null}
      </TD>
      <TD>
        <StatusCode code={e.statusCode} />
      </TD>
      <TD className="whitespace-nowrap text-xs text-gray-500">{formatMs(e.durationMs)}</TD>
      <TD className="max-w-[240px]">
        <ActorCell e={e} />
      </TD>
    </TR>
  );
}

/** Compact timeline item (detail page). */
export function TimelineItem({ e, current }: { e: MonitorEvent; current?: boolean }) {
  return (
    <li className={`relative pl-5 ${current ? "font-medium" : ""}`}>
      <span
        className={`absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full ${
          current
            ? "bg-brand-600 ring-4 ring-brand-100"
            : e.level === "ERROR" || e.level === "FATAL"
              ? "bg-red-500"
              : e.level === "WARN"
                ? "bg-yellow-400"
                : "bg-gray-300"
        }`}
      />
      <Link href={`/monitoring/events/${e.id}`} className="block rounded px-1 hover:bg-gray-50">
        <span className="text-xs text-gray-400">{new Date(e.createdAt).toLocaleTimeString()}</span>{" "}
        <span className="font-mono text-xs text-gray-800">{describeEvent(e)}</span>{" "}
        {e.statusCode ? <StatusCode code={e.statusCode} /> : null} <SourceTag source={e.source} />
        {e.message && e.level !== "INFO" ? (
          <div className="truncate text-xs text-gray-500">{e.message}</div>
        ) : null}
      </Link>
    </li>
  );
}

/** Tiny stacked bar chart of the hourly trend (no chart library needed). */
export function HourlyBars({
  data,
}: {
  data: Array<{ hour: string; info: number; warn: number; error: number }>;
}) {
  if (data.length === 0) return <p className="text-sm text-gray-400">No events in this period.</p>;
  const max = Math.max(...data.map((d) => d.info + d.warn + d.error), 1);
  return (
    <div>
      <div className="flex h-32 items-end gap-[2px]">
        {data.map((d) => {
          const total = d.info + d.warn + d.error;
          return (
            <div
              key={d.hour}
              className="group relative flex h-full min-w-[3px] flex-1 flex-col justify-end"
              title={`${new Date(d.hour).toLocaleString()} — ${d.error} errors, ${d.warn} warnings, ${d.info} actions`}
            >
              <div style={{ height: `${(d.error / max) * 100}%` }} className="bg-red-500" />
              <div style={{ height: `${(d.warn / max) * 100}%` }} className="bg-yellow-400" />
              <div style={{ height: `${(d.info / max) * 100}%` }} className="bg-gray-300" />
              {total === 0 ? <div className="h-px bg-gray-200" /> : null}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-4 text-xs text-gray-500">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-red-500" /> Errors
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-yellow-400" /> Warnings
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-gray-300" /> Actions
        </span>
      </div>
    </div>
  );
}
