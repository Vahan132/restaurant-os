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
  Select,
  Skeleton,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  type AiProviderCode,
  type AiProviderStatus,
  type AiSettings,
  useAiModels,
  useAiSettings,
  useTestAiProvider,
  useUpdateAiProvider,
  useUpdateAiSettings,
} from "@/lib/ai-content-api";

const KEY_HELP: Record<AiProviderCode, string> = {
  OPENAI: "Create one at platform.openai.com → API keys.",
  ANTHROPIC:
    "Create one at console.anthropic.com → API keys. Claude is called through Anthropic's OpenAI SDK compatibility endpoint.",
  GEMINI: "Create one in Google AI Studio → Get API key (aistudio.google.com).",
};

const KEY_PLACEHOLDER: Record<AiProviderCode, string> = {
  OPENAI: "sk-…",
  ANTHROPIC: "sk-ant-…",
  GEMINI: "AIza…",
};

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "—";
}

function Pill({ tone, children }: { tone: "ok" | "off" | "bad"; children: React.ReactNode }) {
  const cls =
    tone === "ok"
      ? "bg-green-100 text-green-800"
      : tone === "bad"
        ? "bg-red-100 text-red-800"
        : "bg-gray-100 text-gray-600";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

/* ───────────────────────── one provider ───────────────────────── */

function ProviderCard({
  p,
  encryptionAvailable,
  testModel,
}: {
  p: AiProviderStatus;
  encryptionAvailable: boolean;
  /** Model the jobs use with this provider (used by Test). */
  testModel: string | undefined;
}) {
  const toast = useToast();
  const update = useUpdateAiProvider();
  const test = useTestAiProvider();
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(p.baseUrl ?? "");
  useEffect(() => setBaseUrl(p.baseUrl ?? ""), [p.baseUrl]);

  const keySource = p.apiKeyConfigured
    ? `Saved key ending in …${p.apiKeyLast4}`
    : p.envKeyPresent
      ? "Using the key from the server environment"
      : "No API key yet";

  async function save() {
    try {
      await update.mutateAsync({
        provider: p.provider,
        apiKey: apiKey.trim() || undefined,
        ...(p.provider !== "GEMINI" ? { baseUrl: baseUrl.trim() } : {}),
      });
      setApiKey("");
      toast.success(`${p.label} saved`);
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  async function remove() {
    try {
      await update.mutateAsync({ provider: p.provider, clearApiKey: true });
      toast.success(`${p.label} key removed`);
    } catch (err) {
      toast.error("Could not remove the key", getErrorMessage(err));
    }
  }

  async function runTest() {
    try {
      const r = await test.mutateAsync({ provider: p.provider, model: testModel });
      if (r.ok) toast.success(`${p.label} is working`, r.sample ?? undefined);
      else toast.error(`${p.label} test failed`, r.error ?? undefined);
    } catch (err) {
      toast.error(`${p.label} test failed`, getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-3 border-t border-gray-100 pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-gray-900">{p.label}</h3>
        <Pill tone={p.ready ? (p.lastTestOk === false ? "bad" : "ok") : "off"}>
          {p.ready ? (p.lastTestOk === false ? "Test failed" : "Connected") : "Not connected"}
        </Pill>
        <span className="text-xs text-gray-500">{keySource}</span>
      </div>
      <Field
        label="API key"
        htmlFor={`key-${p.provider}`}
        hint={
          p.apiKeyConfigured
            ? "Leave blank to keep the saved key. Paste a new one to replace it."
            : `${KEY_HELP[p.provider]} It is stored encrypted and never shown again.`
        }
      >
        <Input
          id={`key-${p.provider}`}
          type="password"
          autoComplete="off"
          placeholder={
            p.apiKeyConfigured ? `••••••••${p.apiKeyLast4}` : KEY_PLACEHOLDER[p.provider]
          }
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          disabled={!encryptionAvailable}
        />
      </Field>
      {p.provider !== "GEMINI" ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-gray-600">Advanced: base URL</summary>
          <div className="mt-2">
            <Field
              label="OpenAI-compatible base URL"
              htmlFor={`url-${p.provider}`}
              hint={`Blank = ${p.defaultBaseUrl}. Use for Azure OpenAI, OpenRouter or a proxy.`}
            >
              <Input
                id={`url-${p.provider}`}
                placeholder={p.defaultBaseUrl}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </Field>
          </div>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={save} loading={update.isPending}>
          Save
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={runTest}
          loading={test.isPending}
          disabled={!p.ready}
        >
          Test{testModel ? ` with ${testModel}` : ""}
        </Button>
        {p.apiKeyConfigured ? (
          <Button size="sm" variant="secondary" onClick={remove} disabled={update.isPending}>
            Remove key
          </Button>
        ) : null}
        <span className="text-xs text-gray-500">
          Last test: {formatDate(p.lastTestAt)}
          {p.lastTestOk === true ? " · OK" : ""}
          {p.lastTestOk === false ? ` · ${p.lastTestError ?? "failed"}` : ""}
        </span>
      </div>
    </div>
  );
}

/* ───────────────────────── provider + model picker ───────────────────────── */

function ModelPicker({
  id,
  data,
  provider,
  model,
  onProvider,
  onModel,
}: {
  id: string;
  data: AiSettings;
  provider: AiProviderCode;
  model: string;
  onProvider: (p: AiProviderCode) => void;
  onModel: (m: string) => void;
}) {
  const [listOpen, setListOpen] = useState(false);
  const info = data.providers.find((p) => p.provider === provider);
  const models = useAiModels(provider, listOpen && !!info?.ready);
  const options = [...new Set([...(info?.suggestedModels ?? []), ...(models.data?.models ?? [])])];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Provider" htmlFor={`${id}-provider`}>
        <Select
          id={`${id}-provider`}
          value={provider}
          onChange={(e) => onProvider(e.target.value as AiProviderCode)}
        >
          {data.providers.map((p) => (
            <option key={p.provider} value={p.provider}>
              {p.label}
              {p.ready ? "" : " (not connected)"}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Model"
        htmlFor={`${id}-model`}
        hint={
          models.data?.error
            ? `Could not list models: ${models.data.error}`
            : listOpen && models.data
              ? `${models.data.models.length} models available to this key.`
              : "Pick a suggestion or type any model id the provider offers."
        }
      >
        <div className="flex gap-2">
          <Input
            id={`${id}-model`}
            list={`${id}-models`}
            value={model}
            onChange={(e) => onModel(e.target.value)}
            placeholder={info?.suggestedModels[0]}
          />
          <Button
            size="sm"
            variant="secondary"
            type="button"
            onClick={() => setListOpen(true)}
            loading={models.isFetching}
            disabled={!info?.ready}
          >
            List models
          </Button>
        </div>
        <datalist id={`${id}-models`}>
          {options.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </Field>
    </div>
  );
}

/* ───────────────────────── page ───────────────────────── */

/** AI-1 / AI-2 — connect OpenAI, Claude and Gemini; pick a model for each job. */
export default function AiSettingsPage() {
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useAiSettings();
  const update = useUpdateAiSettings();

  const [tProvider, setTProvider] = useState<AiProviderCode>("GEMINI");
  const [tModel, setTModel] = useState("");
  const [aProvider, setAProvider] = useState<AiProviderCode>("ANTHROPIC");
  const [aModel, setAModel] = useState("");
  const [aLimit, setALimit] = useState("300");

  useEffect(() => {
    if (!data) return;
    setTProvider(data.translation.provider);
    setTModel(data.translation.model);
    setAProvider(data.assistant.provider);
    setAModel(data.assistant.model);
    setALimit(String(data.assistant.monthlyLimit));
  }, [data]);

  if (isLoading) {
    return (
      <div>
        <PageHeader title="AI" description="AI providers, translation and the admin assistant." />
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

  const modelFor = (p: AiProviderCode) =>
    p === aProvider ? aModel : p === tProvider ? tModel : undefined;

  async function saveTranslation() {
    try {
      await update.mutateAsync({ translationProvider: tProvider, translationModel: tModel.trim() });
      toast.success("Translation settings saved");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  async function toggleTranslation(enabled: boolean) {
    try {
      await update.mutateAsync({ enabled });
      toast.success(enabled ? "Translation turned on" : "Translation turned off");
    } catch (err) {
      toast.error("Could not update", getErrorMessage(err));
    }
  }

  async function saveAssistant(extra?: { assistantEnabled?: boolean }) {
    const limit = Number(aLimit);
    if (!Number.isInteger(limit) || limit < 0 || limit > 100000) {
      toast.error("Monthly limit must be a whole number from 0 to 100,000");
      return;
    }
    try {
      await update.mutateAsync({
        assistantProvider: aProvider,
        assistantModel: aModel.trim(),
        assistantMonthlyLimit: limit,
        ...extra,
      });
      toast.success(
        extra?.assistantEnabled === true
          ? "Assistant turned on"
          : extra?.assistantEnabled === false
            ? "Assistant turned off"
            : "Assistant settings saved",
      );
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  const tInfo = data.providers.find((p) => p.provider === tProvider);
  const aInfo = data.providers.find((p) => p.provider === aProvider);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="AI"
        description="Connect OpenAI, Claude or Gemini, then choose which one translates content and which one runs the admin assistant."
      />

      {!data.encryptionAvailable ? (
        <p className="mb-6 rounded-md bg-yellow-50 p-3 text-sm text-yellow-900">
          FISCAL_MASTER_KEK is not set on the server, so API keys can&apos;t be stored here. Add it
          to the server .env (<code>openssl rand -hex 32</code>) and restart the API, or set{" "}
          <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code> or <code>GEMINI_API_KEY</code>{" "}
          instead.
        </p>
      ) : null}

      <Card className="mb-6">
        <CardHeader title="Connections" />
        <CardBody className="space-y-4">
          {data.providers.map((p) => (
            <ProviderCard
              key={p.provider}
              p={p}
              encryptionAvailable={data.encryptionAvailable}
              testModel={modelFor(p.provider) || undefined}
            />
          ))}
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader
          title="Translation"
          action={
            <Button
              size="sm"
              variant={data.enabled ? "secondary" : "primary"}
              loading={update.isPending}
              onClick={() => toggleTranslation(!data.enabled)}
            >
              {data.enabled ? "Turn off" : "Turn on"}
            </Button>
          }
        />
        <CardBody className="space-y-4">
          <p className="text-sm">
            <Pill tone={data.ready ? "ok" : "off"}>
              {data.ready ? "Ready" : data.enabled ? "No key for this provider" : "Turned off"}
            </Pill>{" "}
            <span className="text-gray-600">
              Powers the ✨ Translate buttons in{" "}
              <Link href="/content" className="font-medium text-brand-700 hover:underline">
                Content
              </Link>{" "}
              and every multi-language form.
            </span>
          </p>
          <ModelPicker
            id="tr"
            data={data}
            provider={tProvider}
            model={tModel}
            onProvider={(p) => {
              setTProvider(p);
              setTModel(p === data.translation.provider ? data.translation.model : "");
            }}
            onModel={setTModel}
          />
          {!tInfo?.ready ? (
            <p className="text-sm text-yellow-800">Connect {tInfo?.label} above first.</p>
          ) : null}
          <Button onClick={saveTranslation} loading={update.isPending}>
            Save translation settings
          </Button>
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader
          title="Admin assistant"
          action={
            <Button
              size="sm"
              variant={data.assistant.enabled ? "secondary" : "primary"}
              loading={update.isPending}
              onClick={() => saveAssistant({ assistantEnabled: !data.assistant.enabled })}
            >
              {data.assistant.enabled ? "Turn off" : "Turn on"}
            </Button>
          }
        />
        <CardBody className="space-y-4">
          <p className="text-sm">
            <Pill tone={data.assistant.ready ? "ok" : "off"}>
              {data.assistant.ready
                ? "Ready"
                : data.assistant.enabled
                  ? "No key for this provider"
                  : "Turned off"}
            </Pill>{" "}
            <span className="text-gray-600">
              A chat in the restaurant admin. It reads through the restaurant tools as the signed-in
              user, with exactly their permissions, and asks them to confirm before any change.
            </span>
          </p>
          <ModelPicker
            id="as"
            data={data}
            provider={aProvider}
            model={aModel}
            onProvider={(p) => {
              setAProvider(p);
              setAModel(p === data.assistant.provider ? data.assistant.model : "");
            }}
            onModel={setAModel}
          />
          <Field
            label="Messages per account per month"
            htmlFor="as-limit"
            hint="Each question a user sends counts as one. 0 blocks the assistant for everyone."
          >
            <Input
              id="as-limit"
              type="number"
              min={0}
              max={100000}
              inputMode="numeric"
              value={aLimit}
              onChange={(e) => setALimit(e.target.value)}
              className="max-w-[10rem]"
            />
          </Field>
          {!aInfo?.ready ? (
            <p className="text-sm text-yellow-800">Connect {aInfo?.label} above first.</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => saveAssistant()} loading={update.isPending}>
              Save assistant settings
            </Button>
            <span className="text-sm text-gray-600">
              Then switch on <strong>AI assistant</strong> for each account in{" "}
              <Link href="/organizations" className="font-medium text-brand-700 hover:underline">
                Organizations
              </Link>{" "}
              → Features.
            </span>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
