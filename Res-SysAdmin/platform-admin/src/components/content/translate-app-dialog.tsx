"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import customInstance from "@/lib/api-client";
import { getErrorMessage } from "@/lib/errors";
import {
  type ContentEntry,
  type ContentSurface,
  type ContentSurfaceDetail,
  type TranslationError,
  languageLabel,
  useTranslateContent,
} from "@/lib/ai-content-api";

/** Keys per translate request (same as the editor): well under proxy timeouts. */
const TEXT_BATCH = 25;

type Mode = "needed" | "all";

/**
 * Whether `locale` of an entry needs a translation: empty, still the same as
 * the source text, or marked stale because the source changed after it.
 */
export function needsTranslation(e: ContentEntry, source: string, locale: string): boolean {
  if (locale === source) return false;
  const src = e.values[source]?.value?.trim() ?? "";
  if (!src) return false;
  const v = e.values[locale]?.value?.trim() ?? "";
  return !v || v === src || e.staleLocales.includes(locale);
}

interface Job {
  keys: string[];
  targets: string[];
}

/** Groups work into requests: per target set, articles alone, texts in batches. */
export function planJobs(entries: ContentEntry[], source: string, locales: string[], mode: Mode): Job[] {
  const targetsAll = locales.filter((l) => l !== source);
  const groups = new Map<string, { targets: string[]; text: string[]; articles: string[] }>();
  for (const e of entries) {
    const targets =
      mode === "all" ? targetsAll : targetsAll.filter((l) => needsTranslation(e, source, l));
    if (!targets.length || !(e.values[source]?.value ?? "").trim()) continue;
    const id = targets.join(",");
    const g = groups.get(id) ?? { targets, text: [], articles: [] };
    (e.format === "markdown" ? g.articles : g.text).push(e.key);
    groups.set(id, g);
  }
  const jobs: Job[] = [];
  for (const g of groups.values()) {
    for (const key of g.articles) jobs.push({ keys: [key], targets: g.targets });
    for (let i = 0; i < g.text.length; i += TEXT_BATCH) {
      jobs.push({ keys: g.text.slice(i, i + TEXT_BATCH), targets: g.targets });
    }
  }
  return jobs;
}

/**
 * AI-4 — "Translate whole app": one click on the Content list translates every
 * text of one app that needs it (or everything), in batches, with progress and
 * Stop. Runs in this browser tab: keep the page open until it finishes.
 */
export function TranslateAppButton({ surface, disabled }: { surface: ContentSurface; disabled?: boolean }) {
  const toast = useToast();
  const qc = useQueryClient();
  const translate = useTranslateContent(surface.id);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("needed");
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<ContentSurfaceDetail | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; saved: number } | null>(null);
  const stop = useRef(false);

  const source = detail?.defaultLocale ?? "en";
  const locales = detail?.locales ?? surface.locales;
  const targets = locales.filter((l) => l !== source);
  const neededCount = detail
    ? detail.entries.filter((e) => targets.some((l) => needsTranslation(e, source, l))).length
    : 0;
  const count = mode === "all" ? (detail?.entries.length ?? 0) : neededCount;

  async function openDialog() {
    setOpen(true);
    setLoading(true);
    try {
      // Opening loads (and on first use syncs) the app's text list.
      setDetail(
        await customInstance<ContentSurfaceDetail>({
          url: `/platform/content/${encodeURIComponent(surface.id)}`,
          method: "GET",
        }),
      );
    } catch (err) {
      toast.error("Could not load this app's texts", getErrorMessage(err));
      setOpen(false);
    } finally {
      setLoading(false);
    }
  }

  async function run() {
    if (!detail) return;
    const jobs = planJobs(detail.entries, source, locales, mode);
    const total = jobs.reduce((n, j) => n + j.keys.length, 0);
    if (!total) {
      toast.success("Nothing to translate", "Every text already has its translations.");
      return;
    }
    stop.current = false;
    setProgress({ done: 0, total, saved: 0 });
    const errors: TranslationError[] = [];
    let done = 0;
    let saved = 0;
    try {
      for (const job of jobs) {
        if (stop.current) break;
        const r = await translate.mutateAsync({
          keys: job.keys,
          sourceLocale: source,
          targetLocales: job.targets,
        });
        errors.push(...r.errors);
        saved += r.saved;
        done += job.keys.length;
        setProgress({ done, total, saved });
      }
      toast.success(
        stop.current ? "Translation stopped" : `${surface.name} translated`,
        `${saved} translation(s) saved${errors.length ? `, ${errors.length} skipped by the safety checks` : ""}.`,
      );
      if (!stop.current) setOpen(false);
    } catch (err) {
      toast.error("Translation stopped", getErrorMessage(err));
    } finally {
      setProgress(null);
      void qc.invalidateQueries();
    }
  }

  const running = progress !== null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          void openDialog();
        }}
      >
        ✨ Translate whole app
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (running) return; // Stop first
          setOpen(false);
        }}
        title={`Translate ${surface.name}`}
      >
        {loading || !detail ? (
          <p className="text-sm text-gray-500">Loading the app&apos;s texts…</p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              From {languageLabel(source)} into {targets.map(languageLabel).join(", ")}, with the
              platform&apos;s translation model. Every result passes the same safety checks as in the
              editor (placeholders, tags); unsafe ones are skipped.
            </p>
            <fieldset className="space-y-2" disabled={running}>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  checked={mode === "needed"}
                  onChange={() => setMode("needed")}
                  className="mt-1"
                />
                <span>
                  <span className="font-medium text-gray-900">Only texts that need it ({neededCount})</span>
                  <span className="block text-gray-500">
                    Empty, still in {languageLabel(source)}, or changed in {languageLabel(source)} since
                    they were translated.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="mode"
                  checked={mode === "all"}
                  onChange={() => setMode("all")}
                  className="mt-1"
                />
                <span>
                  <span className="font-medium text-gray-900">Everything ({detail.entries.length})</span>
                  <span className="block text-gray-500">
                    Replaces all existing translations, including ones written by hand.
                  </span>
                </span>
              </label>
            </fieldset>
            {running ? (
              <div className="space-y-2">
                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                  />
                </div>
                <p className="text-sm text-gray-600">
                  {progress.done} of {progress.total} texts · {progress.saved} translations saved. Keep
                  this page open.
                </p>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              {running ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    stop.current = true;
                  }}
                >
                  Stop
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button disabled={count === 0} onClick={() => void run()}>
                    Translate {count} text{count === 1 ? "" : "s"}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
