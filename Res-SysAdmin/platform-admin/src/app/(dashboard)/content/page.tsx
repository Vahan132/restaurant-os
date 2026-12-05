"use client";

import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardBody, ErrorState, Skeleton } from "@/components/ui/primitives";
import { getErrorMessage } from "@/lib/errors";
import { languageLabel, useAiSettings, useContentSurfaces } from "@/lib/ai-content-api";

/** CONTENT-1 — the apps whose text can be edited and translated here. */
export default function ContentPage() {
  const { data, isLoading, isError, error, refetch } = useContentSurfaces();
  const ai = useAiSettings();

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Content"
        description="Edit every title, paragraph and button of the apps, in every language, and translate with Gemini."
      />

      {ai.data && !ai.data.ready ? (
        <p className="mb-4 rounded-md bg-yellow-50 p-3 text-sm text-yellow-900">
          Gemini isn&apos;t connected yet, so Translate buttons are off. You can still edit text by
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

      <div className="grid gap-4 sm:grid-cols-2">
        {data?.map((s) => (
          <Link key={s.id} href={`/content/${s.id}`} className="block">
            <Card className="h-full transition-shadow hover:shadow-md">
              <CardBody className="space-y-2">
                <p className="text-base font-semibold text-gray-900">{s.name}</p>
                <p className="text-sm text-gray-500">{s.description}</p>
                <p className="text-xs text-gray-500">
                  {s.synced
                    ? `${s.entryCount} texts · ${s.overrideCount} edited · ${s.locales.map(languageLabel).join(", ")}`
                    : "Not loaded yet — open to load its texts"}
                </p>
              </CardBody>
            </Card>
          </Link>
        ))}
        <Card className="border-dashed">
          <CardBody className="space-y-2">
            <p className="text-base font-semibold text-gray-400">Web & mobile apps</p>
            <p className="text-sm text-gray-400">
              Admin, POS, kitchen, QR menu and the mobile apps will be added here next.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
