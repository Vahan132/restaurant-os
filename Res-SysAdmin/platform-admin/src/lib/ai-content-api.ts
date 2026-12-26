import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";

/**
 * Hand-written hooks for AI-1 (Gemini settings + translate) and CONTENT-1
 * (editable app content) — the orval client isn't regenerated for these yet.
 */

/* ───────────────────────────── AI settings ───────────────────────────── */

export interface AiSettings {
  provider: "GEMINI";
  enabled: boolean;
  model: string;
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  encryptionAvailable: boolean;
  envKeyPresent: boolean;
  ready: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: string | null;
  /** AI-2: every provider connection (Gemini, OpenAI, Claude). */
  providers: AiProviderStatus[];
  translation: { provider: AiProviderCode; model: string };
  assistant: {
    provider: AiProviderCode;
    model: string;
    enabled: boolean;
    monthlyLimit: number;
    ready: boolean;
  };
}

export type AiProviderCode = "OPENAI" | "ANTHROPIC" | "GEMINI";

export interface AiProviderStatus {
  provider: AiProviderCode;
  label: string;
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  envKeyPresent: boolean;
  ready: boolean;
  baseUrl: string | null;
  defaultBaseUrl: string;
  suggestedModels: string[];
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
}

export interface UpdateAiSettings {
  enabled?: boolean;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  translationProvider?: AiProviderCode;
  translationModel?: string;
  assistantEnabled?: boolean;
  assistantProvider?: AiProviderCode;
  assistantModel?: string;
  assistantMonthlyLimit?: number;
}

export interface UpdateAiProvider {
  apiKey?: string;
  clearApiKey?: boolean;
  baseUrl?: string;
}

export interface AiTestResult {
  ok: boolean;
  error: string | null;
  sample: string | null;
}

/** i18next = `{{name}}` placeholders (customer mobile app). */
export type ContentFormat = "text" | "icu" | "markdown" | "i18next";

export interface TranslationError {
  id: string;
  locale: string;
  message: string;
}

export interface TranslateTextsResult {
  translations: Record<string, Record<string, string>>;
  errors: TranslationError[];
}

const AI_KEY = ["platform", "ai-settings"] as const;

export function useAiSettings() {
  return useQuery({
    queryKey: AI_KEY,
    queryFn: () => customInstance<AiSettings>({ url: "/platform/ai/settings", method: "GET" }),
    staleTime: 30_000,
  });
}

export function useUpdateAiSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateAiSettings) =>
      customInstance<AiSettings>({ url: "/platform/ai/settings", method: "PUT", data }),
    onSuccess: (s) => qc.setQueryData(AI_KEY, s),
  });
}

export function useTestAi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      customInstance<AiTestResult>({ url: "/platform/ai/settings/test", method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: AI_KEY }),
  });
}

/** AI-2: save / replace / remove one provider's key (and base URL). */
export function useUpdateAiProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ provider, ...data }: UpdateAiProvider & { provider: AiProviderCode }) =>
      customInstance<AiSettings>({
        url: `/platform/ai/providers/${provider.toLowerCase()}`,
        method: "PUT",
        data,
      }),
    onSuccess: (s) => qc.setQueryData(AI_KEY, s),
  });
}

/** AI-2: one short message to the provider with `model`. */
export function useTestAiProvider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ provider, model }: { provider: AiProviderCode; model?: string }) =>
      customInstance<AiTestResult>({
        url: `/platform/ai/providers/${provider.toLowerCase()}/test`,
        method: "POST",
        data: model ? { model } : {},
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: AI_KEY }),
  });
}

/** AI-2: model ids the saved key can use (fetched on demand). */
export function useAiModels(provider: AiProviderCode, enabled: boolean) {
  return useQuery({
    queryKey: ["platform", "ai-models", provider],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: () =>
      customInstance<{ models: string[]; error: string | null }>({
        url: `/platform/ai/providers/${provider.toLowerCase()}/models`,
        method: "GET",
      }),
  });
}

/** Translate free text (nothing saved) — used by Translate buttons in forms. */
export function useTranslateTexts() {
  return useMutation({
    mutationFn: (data: {
      sourceLocale: string;
      targetLocales: string[];
      texts: Record<string, string>;
      format?: ContentFormat;
      context?: string;
    }) =>
      customInstance<TranslateTextsResult>({ url: "/platform/ai/translate", method: "POST", data }),
  });
}

/* ───────────────────────────── content ───────────────────────────── */

export interface ContentValue {
  value: string;
  bundled: string;
  overridden: boolean;
  source: "MANUAL" | "AI" | null;
  updatedAt: string | null;
}

export interface ContentEntry {
  key: string;
  section: string;
  format: ContentFormat;
  values: Record<string, ContentValue>;
  staleLocales: string[];
}

export interface ContentSurface {
  id: string;
  kind?: "website" | "web-app" | "mobile-app";
  name: string;
  description: string;
  synced: boolean;
  syncedAt: string | null;
  locales: string[];
  defaultLocale: string | null;
  entryCount: number;
  overrideCount: number;
}

export interface ContentSurfaceDetail extends ContentSurface {
  entries: ContentEntry[];
}

export interface TranslateContentResult extends TranslateTextsResult {
  saved: number;
}

const SURFACES_KEY = ["platform", "content"] as const;
const surfaceKey = (id: string) => ["platform", "content", id] as const;

export function useContentSurfaces() {
  return useQuery({
    queryKey: SURFACES_KEY,
    // The API wraps lists in { data, pagination }; customInstance turns that into
    // { items, pagination }. Accept every shape so the page never gets a non-array.
    queryFn: async () => {
      const body = await customInstance<
        ContentSurface[] | { items?: ContentSurface[]; data?: ContentSurface[] }
      >({
        url: "/platform/content",
        method: "GET",
      });
      if (Array.isArray(body)) return body;
      return body?.items ?? body?.data ?? [];
    },
  });
}

export function useContentSurface(id: string) {
  return useQuery({
    queryKey: surfaceKey(id),
    queryFn: () =>
      customInstance<ContentSurfaceDetail>({
        url: `/platform/content/${encodeURIComponent(id)}`,
        method: "GET",
      }),
    retry: false,
  });
}

export function useSyncContent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      customInstance<ContentSurface>({
        url: `/platform/content/${encodeURIComponent(id)}/sync`,
        method: "POST",
      }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: SURFACES_KEY });
    },
  });
}

export function useSaveContent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changes: Array<{ key: string; locale: string; value: string }>) =>
      customInstance<ContentSurfaceDetail>({
        url: `/platform/content/${encodeURIComponent(id)}/values`,
        method: "PUT",
        data: { changes },
      }),
    onSuccess: (d) => {
      qc.setQueryData(surfaceKey(id), d);
      qc.invalidateQueries({ queryKey: SURFACES_KEY, exact: true });
    },
  });
}

export function useRevertContent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: Array<{ key: string; locale: string }>) =>
      customInstance<ContentSurfaceDetail>({
        url: `/platform/content/${encodeURIComponent(id)}/revert`,
        method: "POST",
        data: { items },
      }),
    onSuccess: (d) => {
      qc.setQueryData(surfaceKey(id), d);
      qc.invalidateQueries({ queryKey: SURFACES_KEY, exact: true });
    },
  });
}

/** Translate content keys with Gemini; the server saves them (source "AI"). */
export function useTranslateContent(id: string) {
  return useMutation({
    mutationFn: (data: {
      keys: string[];
      sourceLocale?: string;
      targetLocales?: string[];
      save?: boolean;
    }) =>
      customInstance<TranslateContentResult>({
        url: `/platform/content/${encodeURIComponent(id)}/translate`,
        method: "POST",
        data,
      }),
  });
}

export function useRefreshContent(id: string) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: surfaceKey(id) });
}

export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  hy: "Armenian",
  ru: "Russian",
};

export function languageLabel(locale: string): string {
  return LANGUAGE_LABELS[locale] ?? locale.toUpperCase();
}
