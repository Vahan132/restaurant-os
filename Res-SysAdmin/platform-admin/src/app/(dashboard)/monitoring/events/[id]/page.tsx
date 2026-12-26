"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import {
  ActorCell,
  LevelBadge,
  SourceTag,
  StatusCode,
  TimelineItem,
} from "@/components/monitoring/monitor-bits";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Skeleton,
} from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { describeEvent, formatMs, timeAgo, useMonitorEvent } from "@/lib/monitoring-api";

/**
 * MONITOR-1 — one monitoring event: what failed, the stack, the redacted
 * request / client context, everything with the same request id, and what the
 * same person did in the hour before (to reproduce what the user saw).
 */
export default function MonitorEventPage() {
  const { id } = useParams<{ id: string }>();
  const { data: e, isLoading, isError, error, refetch } = useMonitorEvent(id);

  if (isError) {
    return (
      <Card>
        <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />
      </Card>
    );
  }
  if (isLoading || !e) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const breadcrumbs = Array.isArray(e.context?.breadcrumbs)
    ? (e.context?.breadcrumbs as Array<Record<string, unknown>>)
    : [];
  const contextWithoutCrumbs = e.context
    ? Object.fromEntries(Object.entries(e.context).filter(([k]) => k !== "breadcrumbs"))
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={describeEvent(e)}
        description={`${formatDateTime(e.createdAt)} · ${timeAgo(e.createdAt)}`}
        action={
          <Link href="/monitoring?tab=events">
            <Button variant="secondary" size="sm">
              ← All events
            </Button>
          </Link>
        }
      />

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <LevelBadge level={e.level} />
            <SourceTag source={e.source} />
            <span className="text-xs text-gray-500">{e.kind}</span>
            {e.statusCode ? <StatusCode code={e.statusCode} /> : null}
            {e.durationMs !== null ? (
              <span className="text-xs text-gray-500">{formatMs(e.durationMs)}</span>
            ) : null}
          </div>
          {e.message ? (
            <p className="whitespace-pre-wrap break-words text-sm text-gray-900">
              {e.errorCode ? <span className="font-mono text-red-700">{e.errorCode}: </span> : null}
              {e.message}
            </p>
          ) : null}
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Item label="Who / where">
              <ActorCell e={e} />
            </Item>
            <Item label="Request ID">
              <Copyable text={e.requestId} />
            </Item>
            <Item label="Endpoint">
              <span className="break-all font-mono text-xs">
                {e.method} {e.path ?? "—"}
              </span>
            </Item>
            <Item label="Device">
              <span className="break-all text-xs text-gray-600">{e.userAgent ?? "—"}</span>
            </Item>
            <Item label="IP">{e.ip ?? "—"}</Item>
            <Item label="App version">{e.appVersion ?? "—"}</Item>
          </dl>
          <div className="flex flex-wrap gap-2">
            {e.actorId ? (
              <Link href={`/monitoring?tab=events&actorId=${encodeURIComponent(e.actorId)}`}>
                <Button variant="secondary" size="sm">
                  Everything this person did
                </Button>
              </Link>
            ) : null}
            {e.organizationId ? (
              <Link href={`/organizations/${e.organizationId}`}>
                <Button variant="secondary" size="sm">
                  Open organization
                </Button>
              </Link>
            ) : null}
            {e.fingerprint ? (
              <Link href={`/monitoring?tab=events&fingerprint=${e.fingerprint}`}>
                <Button variant="secondary" size="sm">
                  All occurrences
                </Button>
              </Link>
            ) : null}
          </div>
          {e.group ? (
            <p className="text-xs text-gray-500">
              This error happened {e.group.last24h}× in the last 24 h, {e.group.last7d}× in 7 days (
              {e.group.total} total). First seen {formatDateTime(e.group.firstSeen)}.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="What happened before" />
          <CardBody>
            {e.timeline.length === 0 ? (
              <p className="text-sm text-gray-400">
                No other activity recorded for this person in the hour before.
              </p>
            ) : (
              <ol className="space-y-2 border-l border-gray-100 pl-1">
                {e.timeline.map((t) => (
                  <TimelineItem key={t.id} e={t} current={t.id === e.id} />
                ))}
              </ol>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="App steps (breadcrumbs)" />
          <CardBody>
            {breadcrumbs.length === 0 ? (
              <p className="text-sm text-gray-400">
                {e.kind === "CLIENT"
                  ? "The app sent no steps."
                  : "Only app error reports carry steps."}
              </p>
            ) : (
              <ol className="space-y-1.5 text-xs">
                {breadcrumbs.map((b, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0 text-gray-400">
                      {typeof b.t === "string" ? new Date(b.t).toLocaleTimeString() : ""}
                    </span>
                    <span className="shrink-0 rounded bg-gray-100 px-1 text-gray-600">
                      {String(b.type ?? "")}
                    </span>
                    <span className="break-all text-gray-800">{String(b.message ?? "")}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>

      {e.related.length ? (
        <Card>
          <CardHeader title="Same request (app ↔ API)" />
          <CardBody>
            <ol className="space-y-2">
              {e.related.map((r) => (
                <TimelineItem key={r.id} e={r} />
              ))}
            </ol>
          </CardBody>
        </Card>
      ) : null}

      {e.stack ? (
        <Card>
          <CardHeader title="Stack trace" action={<CopyButton text={e.stack} />} />
          <pre className="max-h-[480px] overflow-auto bg-gray-950 p-4 text-xs leading-relaxed text-gray-100">
            {e.stack}
          </pre>
        </Card>
      ) : null}

      {contextWithoutCrumbs && Object.keys(contextWithoutCrumbs).length ? (
        <Card>
          <CardHeader
            title="Details (secrets are hidden)"
            action={<CopyButton text={JSON.stringify(contextWithoutCrumbs, null, 2)} />}
          />
          <pre className="max-h-[480px] overflow-auto p-4 text-xs leading-relaxed text-gray-800">
            {JSON.stringify(contextWithoutCrumbs, null, 2)}
          </pre>
        </Card>
      ) : null}
    </div>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-gray-900">{children}</dd>
    </div>
  );
}

function Copyable({ text }: { text: string | null }) {
  if (!text) return <>—</>;
  return (
    <span className="flex items-center gap-2">
      <Link
        href={`/monitoring?tab=events&q=${encodeURIComponent(text)}`}
        className="break-all font-mono text-xs text-brand-700 hover:underline"
      >
        {text}
      </Link>
      <CopyButton text={text} />
    </span>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="text-xs text-gray-500 hover:text-gray-800"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
