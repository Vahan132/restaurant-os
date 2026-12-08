"use client";

import { useState } from "react";
import { Button, Textarea } from "@/components/ui/primitives";
import { type ContentEntry, languageLabel } from "@/lib/ai-content-api";

export interface EntryRowProps {
  entry: ContentEntry;
  locales: string[];
  sourceLocale: string;
  aiReady: boolean;
  busy: boolean;
  draftOf: (key: string, locale: string) => string | undefined;
  setDraft: (key: string, locale: string, value: string) => void;
  onSave: (entry: ContentEntry) => void;
  onTranslate: (entry: ContentEntry, targets: string[]) => void;
  onRevert: (entry: ContentEntry, locale: string) => void;
}

function rowsFor(text: string, markdown: boolean): number {
  if (markdown) return 16;
  const lines = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 60)), 0);
  return Math.min(8, Math.max(1, lines));
}

/** One content key with an editor per language (CONTENT-1). */
export function EntryRow({
  entry,
  locales,
  sourceLocale,
  aiReady,
  busy,
  draftOf,
  setDraft,
  onSave,
  onTranslate,
  onRevert,
}: EntryRowProps) {
  const markdown = entry.format === "markdown";
  const [open, setOpen] = useState(!markdown);
  const targets = locales.filter((l) => l !== sourceLocale);
  const dirty = locales.some((l) => {
    const d = draftOf(entry.key, l);
    return d !== undefined && d !== entry.values[l]?.value;
  });
  const sourceText = draftOf(entry.key, sourceLocale) ?? entry.values[sourceLocale]?.value ?? "";

  return (
    <div className="border-b border-gray-100 px-4 py-4 last:border-b-0">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <code className="break-all text-xs text-gray-500">{entry.key}</code>
        {entry.format === "icu" || entry.format === "i18next" ? (
          <span
            className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700"
            title="Has placeholders like {brand} — keep them exactly as they are."
          >
            {"{ } placeholders"}
          </span>
        ) : null}
        {markdown ? (
          <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">
            Article (Markdown)
          </span>
        ) : null}
        {entry.staleLocales.length ? (
          <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-[10px] font-medium text-yellow-800">
            Needs translation: {entry.staleLocales.map((l) => l.toUpperCase()).join(", ")}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          {markdown ? (
            <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
              {open ? "Collapse" : "Edit article"}
            </Button>
          ) : null}
          {dirty ? (
            <Button size="sm" onClick={() => onSave(entry)} loading={busy}>
              Save
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onTranslate(entry, targets)}
            loading={busy}
            disabled={!aiReady || !sourceText.trim() || !targets.length}
            title={
              aiReady
                ? `Translate ${languageLabel(sourceLocale)} into ${targets.map(languageLabel).join(", ")} and save`
                : "Set up translation in Platform Admin → AI first"
            }
          >
            <span aria-hidden>✨</span> Translate from {sourceLocale.toUpperCase()}
          </Button>
        </div>
      </div>

      {!open ? (
        <p className="line-clamp-2 text-sm text-gray-600">
          {(entry.values[sourceLocale]?.value ?? "").replace(/[#*<>`]/g, "").slice(0, 240)}
        </p>
      ) : (
        <div className={markdown ? "grid gap-3" : "grid gap-3 lg:grid-cols-3"}>
          {locales.map((l) => {
            const v = entry.values[l];
            const draft = draftOf(entry.key, l);
            const value = draft ?? v?.value ?? "";
            const changed = draft !== undefined && draft !== v?.value;
            const isSource = l === sourceLocale;
            return (
              <div key={l} className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 text-xs">
                  <span
                    className={
                      isSource ? "font-semibold text-gray-900" : "font-medium text-gray-600"
                    }
                  >
                    {l.toUpperCase()} · {languageLabel(l)}
                    {isSource ? " (source)" : ""}
                  </span>
                  {changed ? <span className="text-brand-700">● unsaved</span> : null}
                  {!changed && v?.overridden ? (
                    <span
                      className={[
                        "rounded px-1 py-px text-[10px] font-medium",
                        v.source === "AI"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-green-50 text-green-700",
                      ].join(" ")}
                    >
                      {v.source === "AI" ? "AI" : "Edited"}
                    </span>
                  ) : null}
                  <span className="ml-auto flex gap-2">
                    {!isSource && aiReady ? (
                      <button
                        type="button"
                        className="text-gray-500 hover:text-brand-700 disabled:opacity-40"
                        disabled={busy || !sourceText.trim()}
                        onClick={() => onTranslate(entry, [l])}
                        title={`Translate into ${languageLabel(l)} only`}
                      >
                        ✨
                      </button>
                    ) : null}
                    {v?.overridden ? (
                      <button
                        type="button"
                        className="text-gray-500 hover:text-red-600 disabled:opacity-40"
                        disabled={busy}
                        onClick={() => onRevert(entry, l)}
                        title="Go back to the original text"
                      >
                        Revert
                      </button>
                    ) : null}
                  </span>
                </div>
                <Textarea
                  value={value}
                  rows={rowsFor(value, markdown)}
                  onChange={(e) => setDraft(entry.key, l, e.target.value)}
                  className={[
                    markdown ? "font-mono text-xs" : "font-sans text-sm",
                    changed ? "border-brand-400 bg-brand-50/30" : "",
                  ].join(" ")}
                  lang={l}
                  dir="auto"
                  spellCheck
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
