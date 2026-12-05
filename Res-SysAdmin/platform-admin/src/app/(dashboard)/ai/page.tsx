"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  Field,
  Input,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { useAiSettings, useTestAi, useUpdateAiSettings } from "@/lib/ai-content-api";

const SUGGESTED_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"];

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

/** AI-1 — connect Google Gemini, used by every Translate button. */
export default function AiSettingsPage() {
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useAiSettings();
  const update = useUpdateAiSettings();
  const test = useTestAi();

  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");

  useEffect(() => {
    if (data) setModel(data.model);
  }, [data]);

  if (isLoading) {
    return (
      <div>
        <PageHeader title="AI & translation" description="Google Gemini for translating content." />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <ErrorState
        message={getErrorMessage(error, "Could not load AI settings")}
        onRetry={() => refetch()}
      />
    );
  }

  const hasKey = data.apiKeyConfigured || data.envKeyPresent;
  const keySource = data.apiKeyConfigured
    ? `Saved key ending in …${data.apiKeyLast4}`
    : data.envKeyPresent
      ? "Using GEMINI_API_KEY from the server environment"
      : "No API key yet";

  async function save() {
    try {
      const key = apiKey.trim();
      await update.mutateAsync({
        apiKey: key || undefined,
        model: model.trim(),
        // Connecting a key for the first time switches translation on.
        ...(key && !data!.apiKeyConfigured ? { enabled: true } : {}),
      });
      setApiKey("");
      toast.success("Gemini settings saved");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  async function toggle(enabled: boolean) {
    try {
      await update.mutateAsync({ enabled });
      toast.success(enabled ? "Translation turned on" : "Translation turned off");
    } catch (err) {
      toast.error("Could not update", getErrorMessage(err));
    }
  }

  async function removeKey() {
    try {
      await update.mutateAsync({ clearApiKey: true, enabled: false });
      toast.success("API key removed");
    } catch (err) {
      toast.error("Could not remove the key", getErrorMessage(err));
    }
  }

  async function runTest() {
    try {
      const r = await test.mutateAsync();
      if (r.ok) toast.success("Gemini is working", r.sample ?? undefined);
      else toast.error("Gemini test failed", r.error ?? undefined);
    } catch (err) {
      toast.error("Gemini test failed", getErrorMessage(err));
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="AI & translation"
        description="Connect Google Gemini. It powers the Translate buttons in Content and in every multi-language form."
      />

      <Card className="mb-6">
        <CardHeader
          title="Status"
          action={
            hasKey ? (
              <Button
                size="sm"
                variant={data.enabled ? "secondary" : "primary"}
                loading={update.isPending}
                onClick={() => toggle(!data.enabled)}
              >
                {data.enabled ? "Turn off" : "Turn on"}
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-2 text-sm">
          <p>
            <span
              className={[
                "mr-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                data.ready ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600",
              ].join(" ")}
            >
              {data.ready ? "Ready" : hasKey ? "Turned off" : "Not connected"}
            </span>
            {keySource} · model <code>{data.model}</code>
          </p>
          <p className="text-gray-500">
            Last test: {formatDate(data.lastTestAt)}
            {data.lastTestOk === true ? " · OK" : ""}
            {data.lastTestOk === false ? ` · failed: ${data.lastTestError ?? "unknown error"}` : ""}
          </p>
          {!data.encryptionAvailable ? (
            <p className="rounded-md bg-yellow-50 p-3 text-yellow-900">
              FISCAL_MASTER_KEK is not set on the server, so an API key can&apos;t be stored here.
              Add it to the server .env (<code>openssl rand -hex 32</code>) and restart the API, or
              set <code>GEMINI_API_KEY</code> instead.
            </p>
          ) : null}
          {data.ready ? (
            <p className="text-gray-600">
              Next: open{" "}
              <Link href="/content" className="font-medium text-brand-700 hover:underline">
                Content
              </Link>{" "}
              to edit and translate the website.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Google Gemini" />
        <CardBody className="space-y-4">
          <Field
            label="API key"
            htmlFor="geminiKey"
            hint={
              data.apiKeyConfigured
                ? "Leave blank to keep the saved key. Paste a new one to replace it."
                : "Create one in Google AI Studio → Get API key (aistudio.google.com). It is stored encrypted and never shown again."
            }
          >
            <Input
              id="geminiKey"
              type="password"
              autoComplete="off"
              placeholder={data.apiKeyConfigured ? `AIza••••••••${data.apiKeyLast4}` : "AIza…"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              disabled={!data.encryptionAvailable}
            />
          </Field>
          <Field
            label="Model"
            htmlFor="geminiModel"
            hint="Flash is fast and inexpensive; Pro is slower with slightly better wording."
          >
            <Input
              id="geminiModel"
              list="gemini-models"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
            <datalist id="gemini-models">
              {SUGGESTED_MODELS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} loading={update.isPending}>
              Save
            </Button>
            <Button
              variant="secondary"
              onClick={runTest}
              loading={test.isPending}
              disabled={!hasKey}
            >
              Test connection
            </Button>
            {data.apiKeyConfigured ? (
              <Button variant="secondary" onClick={removeKey} disabled={update.isPending}>
                Remove key
              </Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="How translation works" />
        <CardBody className="space-y-2 text-sm text-gray-600">
          <p>
            Write or edit the English text, then press <strong>✨ Translate</strong>. Gemini fills
            in Armenian and Russian; you can still correct any line by hand.
          </p>
          <p>
            Placeholders such as <code>{"{brand}"}</code>, plural rules and formatting tags are
            checked after every translation — a result that would break the page is rejected, not
            saved.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
