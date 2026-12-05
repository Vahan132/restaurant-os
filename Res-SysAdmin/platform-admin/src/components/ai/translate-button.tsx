"use client";

import Link from "next/link";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  type ContentFormat,
  languageLabel,
  useAiSettings,
  useTranslateTexts,
} from "@/lib/ai-content-api";

/**
 * AI-1 — "Translate" button for any multi-language form in Platform Admin.
 * Takes the source text (English by default, otherwise the first filled
 * language), asks Gemini for the other languages and hands the result back.
 */
export function TranslateButton({
  values,
  onTranslated,
  sourceLocale,
  format = "text",
  context,
  size = "sm",
}: {
  /** locale → current text, e.g. { en: "Terrace", ru: "", hy: "" } */
  values: Record<string, string>;
  onTranslated: (next: Record<string, string>) => void;
  /** Force a source language; default: en, else the first non-empty one. */
  sourceLocale?: string;
  format?: ContentFormat;
  /** Where the text is shown, as a hint for the model. */
  context?: string;
  size?: "sm" | "md";
}) {
  const toast = useToast();
  const ai = useAiSettings();
  const translate = useTranslateTexts();

  const locales = Object.keys(values);
  const source =
    sourceLocale ?? (values.en?.trim() ? "en" : locales.find((l) => values[l]?.trim())) ?? "en";
  const targets = locales.filter((l) => l !== source);
  const sourceText = values[source] ?? "";

  if (ai.data && !ai.data.ready) {
    return (
      <Link href="/ai" className="text-xs text-gray-500 underline-offset-2 hover:underline">
        Connect Gemini to translate
      </Link>
    );
  }

  async function run() {
    try {
      const r = await translate.mutateAsync({
        sourceLocale: source,
        targetLocales: targets,
        texts: { v: sourceText },
        format,
        context,
      });
      const got = r.translations.v ?? {};
      const next = { ...values };
      for (const l of targets) if (typeof got[l] === "string") next[l] = got[l];
      onTranslated(next);
      if (r.errors.length) {
        toast.error(
          "Some languages were not translated",
          r.errors.map((e) => `${languageLabel(e.locale)}: ${e.message}`).join(" "),
        );
      } else {
        toast.success(`Translated from ${languageLabel(source)}`);
      }
    } catch (err) {
      toast.error("Translation failed", getErrorMessage(err));
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size={size}
      onClick={run}
      loading={translate.isPending}
      disabled={!sourceText.trim() || !targets.length || ai.isLoading}
      title={`Translate ${languageLabel(source)} into ${targets.map(languageLabel).join(", ")} with Gemini`}
    >
      <span aria-hidden>✨</span> Translate from {source.toUpperCase()}
    </Button>
  );
}
