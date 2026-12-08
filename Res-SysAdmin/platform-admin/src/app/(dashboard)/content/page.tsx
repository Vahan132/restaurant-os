"use client";

import Link from "next/link";
import { TranslateAppButton } from "@/components/content/translate-app-dialog";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardBody, ErrorState, Skeleton } from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/errors";
import {
  type ContentSurface,
  languageLabel,
  useAiSettings,
  useContentSurfaces,
} from "@/lib/ai-content-api";

const GROUPS: Array<{ kind: NonNullable<ContentSurface["kind"]>; title: string; note?: string }> = [
  { kind: "website", title: "Website" },
  { kind: "web-app", title: "Web apps", note: "Edits show up within about a minute." },
  {
    kind: "mobile-app",
    title: "Mobile apps",
    note: "Edits download when the app starts — no app-store update needed.",
  },
];

function SurfaceCard({ s, aiReady }: { s: ContentSurface; aiReady: boolean }) {
  return (
    <Card className="flex h-full flex-col transition-shadow hover:shadow-md">
      <Link href={`/content/${s.id}`} className="block flex-1">
        <CardBody className="space-y-2">
          <p className="text-base font-semibold text-gray-900">{s.name}</p>
          <p className="text-sm text-gray-500">{s.description}</p>
          <p className="text-xs text-gray-500">
            {s.synced
              ? `${s.entryCount} texts · ${s.overrideCount} edited · ${s.locales.map(languageLabel).join(", ")}`
              : "Not loaded yet — open to load its texts"}
          </p>
        </CardBody>
      </Link>
      <div className="border-t border-gray-100 px-4 py-3">
        <TranslateAppButton surface={s} disabled={!aiReady} />
      </div>
    </Card>
  );
}

/** CONTENT-1/2 — every app whose text can be edited and translated here. */
export default function ContentPage() {
  const { data, isLoading, isError, error, refetch } = useContentSurfaces();
  const ai = useAiSettings();

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Content"
        description="Edit every title, paragraph and button of the website and apps, in every language, and translate with AI."
      />

      {ai.data && !ai.data.ready ? (
        <p className="mb-4 rounded-md bg-yellow-50 p-3 text-sm text-yellow-900">
          AI translation isn&apos;t set up yet, so Translate buttons are off. You can still edit text by
          hand.{" "}
          <Link href="/ai" className="font-medium underline">
            Connect Gemini
          </Link>
        </p>
      ) : null}

      {isLoading ? <Skeleton className="h-40 w-full" /> : null}
      {isError ? (
        <ErrorState
          message={getErrorMessage(error, "Could not load content")}
          onRetry={() => refetch()}
        />
      ) : null}

      {data ? (
        <div className="space-y-6">
          {GROUPS.map((g) => {
            const items = data.filter((s) => (s.kind ?? "website") === g.kind);
            if (!items.length) return null;
            return (
              <section key={g.kind} className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                    {g.title}
                  </h2>
                  {g.note ? <span className="text-xs text-gray-400">{g.note}</span> : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((s) => (
                    <SurfaceCard key={s.id} s={s} aiReady={Boolean(ai.data?.ready)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
