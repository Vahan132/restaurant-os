"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { EntryRow } from "@/components/content/entry-row";
import { Button, Card, ErrorState, Input, Select, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import {
  type ContentEntry,
  type TranslationError,
  languageLabel,
  useAiSettings,
  useContentSurface,
  useRefreshContent,
  useRevertContent,
  useSaveContent,
  useSyncContent,
  useTranslateContent,
} from "@/lib/ai-content-api";

const PAGE_SIZE = 30;
/** Keys per translate request — keeps each call well under proxy timeouts. */
const TEXT_BATCH = 25;

const SECTION_LABELS: Record<string, string> = {
  common: "Common",
  metadata: "Page titles & SEO",
  nav: "Header navigation",
  footer: "Footer",
  home: "Home page",
  pricing: "Pricing page",
  plans: "Plans",
  about: "About page",
  auth: "Log in & passwords",
  signup: "Sign-up",
  account: "Account area",
  validation: "Form messages",
  errors: "Error messages",
  docs: "Docs (navigation)",
  docsArticles: "Docs articles",
  legal: "Legal pages",
  notFound: "Page not found",
};

type View = "all" | "edited" | "stale" | "ai";

const draftId = (key: string, locale: string) => `${key}\u0000${locale}`;

export default function ContentEditorPage() {
  const { surface } = useParams<{ surface: string }>();
  const toast = useToast();
  const ai = useAiSettings();
  const { data, isLoading, isError, error, refetch } = useContentSurface(surface);
  const sync = useSyncContent(surface);
  const save = useSaveContent(surface);
  const revert = useRevertContent(surface);
  const translate = useTranslateContent(surface);
  const refresh = useRefreshContent(surface);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("");
  const [view, setView] = useState<View>("all");
  const [page, setPage] = useState(1);
  const [sourceLocale, setSourceLocale] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const cancelBulk = useRef(false);

  const aiReady = Boolean(ai.data?.ready);
  const locales = data?.locales ?? [];
  const source = sourceLocale ?? data?.defaultLocale ?? "en";
  const dirtyCount = useMemo(() => {
    if (!data) return 0;
    const byKey = new Map(data.entries.map((e) => [e.key, e]));
    return Object.entries(drafts).filter(([id, v]) => {
      const [key, locale = ""] = id.split("\u0000");
      return byKey.get(key ?? "")?.values[locale]?.value !== v;
    }).length;
  }, [drafts, data]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirtyCount) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirtyCount]);

  useEffect(() => setPage(1), [search, section, view]);

  const sections = useMemo(() => {
    const s = new Set((data?.entries ?? []).map((e) => e.section));
    return [...s];
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.entries ?? []).filter((e) => {
      if (section && e.section !== section) return false;
      if (view === "edited" && !Object.values(e.values).some((v) => v.overridden)) return false;
      if (view === "stale" && !e.staleLocales.length) return false;
      if (view === "ai" && !Object.values(e.values).some((v) => v.source === "AI")) return false;
      if (!q) return true;
      if (e.key.toLowerCase().includes(q)) return true;
      return Object.values(e.values).some((v) => v.value.toLowerCase().includes(q));
    });
  }, [data, search, section, view]);

  const staleCount = useMemo(
    () => (data?.entries ?? []).filter((e) => e.staleLocales.length).length,
    [data],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const draftOf = useCallback(
    (key: string, locale: string) => drafts[draftId(key, locale)],
    [drafts],
  );
  const setDraft = useCallback((key: string, locale: string, value: string) => {
    setDrafts((d) => ({ ...d, [draftId(key, locale)]: value }));
  }, []);
  const clearDrafts = (keys: Array<[string, string]>) =>
    setDrafts((d) => {
      const next = { ...d };
      for (const [k, l] of keys) delete next[draftId(k, l)];
      return next;
    });

  function changesFor(entry: ContentEntry, only?: string[]) {
    return (only ?? locales)
      .map((l) => ({ key: entry.key, locale: l, value: drafts[draftId(entry.key, l)] }))
      .filter(
        (c): c is { key: string; locale: string; value: string } =>
          c.value !== undefined && c.value !== entry.values[c.locale]?.value,
      );
  }

  function reportErrors(errors: TranslationError[]) {
    if (!errors.length) return;
    const first = errors
      .slice(0, 3)
      .map((e) => `${e.id} (${e.locale.toUpperCase()}): ${e.message}`)
      .join(" · ");
    toast.error(`${errors.length} translation(s) were not saved`, first);
  }

  async function saveRow(entry: ContentEntry) {
    const changes = changesFor(entry);
    if (!changes.length) return;
    setBusyKey(entry.key);
    try {
      await save.mutateAsync(changes);
      clearDrafts(changes.map((c) => [c.key, c.locale]));
      toast.success("Saved", "Live on the site within a minute.");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function saveAll() {
    if (!data) return;
    const changes = data.entries.flatMap((e) => changesFor(e));
    if (!changes.length) return;
    try {
      for (let i = 0; i < changes.length; i += 500)
        await save.mutateAsync(changes.slice(i, i + 500));
      clearDrafts(changes.map((c) => [c.key, c.locale]));
      toast.success(`Saved ${changes.length} change(s)`, "Live on the site within a minute.");
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  async function translateRow(entry: ContentEntry, targets: string[]) {
    setBusyKey(entry.key);
    try {
      // Save an edited source text first so the translation uses it.
      const src = changesFor(entry, [source]);
      if (src.length) {
        await save.mutateAsync(src);
        clearDrafts([[entry.key, source]]);
      }
      const r = await translate.mutateAsync({
        keys: [entry.key],
        sourceLocale: source,
        targetLocales: targets,
      });
      clearDrafts(targets.map((l) => [entry.key, l]));
      await refresh();
      if (r.errors.length) reportErrors(r.errors);
      else toast.success(`Translated into ${targets.map(languageLabel).join(", ")}`);
    } catch (err) {
      toast.error("Translation failed", getErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function revertOne(entry: ContentEntry, locale: string) {
    setBusyKey(entry.key);
    try {
      await revert.mutateAsync([{ key: entry.key, locale }]);
      clearDrafts([[entry.key, locale]]);
      toast.success(`${languageLabel(locale)} restored to the original text`);
    } catch (err) {
      toast.error("Could not revert", getErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function translateMany(entries: ContentEntry[], label: string) {
    if (!entries.length) return;
    if (dirtyCount) {
      toast.error("Save your changes first", "Bulk translation uses the saved text.");
      return;
    }
    const targets = locales.filter((l) => l !== source);
    if (
      !window.confirm(
        `Translate ${entries.length} text(s) (${label}) from ${languageLabel(source)} into ${targets
          .map(languageLabel)
          .join(", ")} with AI? Existing translations of these texts will be replaced.`,
      )
    ) {
      return;
    }
    // Articles go one per request; short texts in batches.
    const batches: string[][] = [];
    let current: string[] = [];
    for (const e of entries) {
      if (e.format === "markdown") batches.push([e.key]);
      else {
        current.push(e.key);
        if (current.length >= TEXT_BATCH) {
          batches.push(current);
          current = [];
        }
      }
    }
    if (current.length) batches.push(current);

    cancelBulk.current = false;
    setBulk({ done: 0, total: entries.length });
    const errors: TranslationError[] = [];
    let saved = 0;
    let done = 0;
    try {
      for (const keys of batches) {
        if (cancelBulk.current) break;
        const r = await translate.mutateAsync({
          keys,
          sourceLocale: source,
          targetLocales: targets,
        });
        errors.push(...r.errors);
        saved += r.saved;
        done += keys.length;
        setBulk({ done, total: entries.length });
      }
      toast.success(
        cancelBulk.current ? "Translation stopped" : "Translation finished",
        `${saved} translation(s) saved.`,
      );
    } catch (err) {
      toast.error("Translation stopped", getErrorMessage(err));
    } finally {
      setBulk(null);
      await refresh();
      reportErrors(errors);
    }
  }

  async function runSync() {
    try {
      const s = await sync.mutateAsync();
      await refetch();
      toast.success("Content list reloaded", `${s.entryCount} texts.`);
    } catch (err) {
      toast.error("Could not load the content list", getErrorMessage(err));
    }
  }

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Content" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    const notSynced = getErrorCode(error) === "CONTENT_CATALOG_NOT_SYNCED";
    return (
      <div className="max-w-2xl">
        <PageHeader title="Content" />
        <ErrorState
          message={getErrorMessage(error, "Could not load content")}
          onRetry={() => refetch()}
        />
        {notSynced ? (
          <div className="text-center">
            <Button onClick={runSync} loading={sync.isPending}>
              Load texts from the app
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="pb-24">
      <PageHeader
        title={`${data.name} content`}
        description={`${data.entryCount} texts in ${locales.map(languageLabel).join(", ")}. Edits go live within a minute. Loaded ${
          data.syncedAt ? new Date(data.syncedAt).toLocaleString() : "—"
        }.`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/content">
              <Button variant="ghost" size="sm">
                All apps
              </Button>
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={runSync}
              loading={sync.isPending}
              title="Reload the list of texts after a website deploy"
            >
              Sync from app
            </Button>
          </div>
        }
      />

      {!aiReady && ai.data ? (
        <p className="mb-4 rounded-md bg-yellow-50 p-3 text-sm text-yellow-900">
          AI translation isn&apos;t set up, so Translate buttons are off.{" "}
          <Link href="/ai" className="font-medium underline">
            Set up translation
          </Link>
        </p>
      ) : null}

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[14rem] flex-1">
            <Input
              placeholder="Search text or key…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search"
            />
          </div>
          <div className="w-48">
            <Select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              aria-label="Section"
            >
              <option value="">All sections</option>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {SECTION_LABELS[s] ?? s}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-44">
            <Select
              value={view}
              onChange={(e) => setView(e.target.value as View)}
              aria-label="Show"
            >
              <option value="all">All texts</option>
              <option value="edited">Edited only</option>
              <option value="stale">Needs translation ({staleCount})</option>
              <option value="ai">Translated by AI</option>
            </Select>
          </div>
          <div className="w-40">
            <Select
              value={source}
              onChange={(e) => setSourceLocale(e.target.value)}
              aria-label="Translate from"
            >
              {locales.map((l) => (
                <option key={l} value={l}>
                  From {languageLabel(l)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3">
          <span className="text-xs text-gray-500">
            {filtered.length} of {data.entryCount} texts
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!aiReady || !!bulk || !staleCount}
              onClick={() =>
                translateMany(
                  data.entries.filter((e) => e.staleLocales.length),
                  "texts changed since their last translation",
                )
              }
            >
              ✨ Translate changed ({staleCount})
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!aiReady || !!bulk || !filtered.length}
              onClick={() =>
                translateMany(
                  filtered,
                  section ? (SECTION_LABELS[section] ?? section) : "everything shown",
                )
              }
            >
              ✨ Translate all shown ({filtered.length})
            </Button>
          </div>
        </div>
        {bulk ? (
          <div className="flex items-center gap-3 border-t border-gray-100 px-4 py-3 text-sm">
            <div className="h-2 flex-1 overflow-hidden rounded bg-gray-100">
              <div
                className="h-full bg-brand-600 transition-all"
                style={{ width: `${Math.round((bulk.done / bulk.total) * 100)}%` }}
              />
            </div>
            <span className="text-xs text-gray-600">
              Translating {bulk.done}/{bulk.total}…
            </span>
            <Button size="sm" variant="ghost" onClick={() => (cancelBulk.current = true)}>
              Stop
            </Button>
          </div>
        ) : null}
      </Card>

      <Card>
        {visible.length ? (
          visible.map((entry) => (
            <EntryRow
              key={entry.key}
              entry={entry}
              locales={locales}
              sourceLocale={source}
              aiReady={aiReady && !bulk}
              busy={busyKey === entry.key}
              draftOf={draftOf}
              setDraft={setDraft}
              onSave={saveRow}
              onTranslate={translateRow}
              onRevert={revertOne}
            />
          ))
        ) : (
          <p className="p-8 text-center text-sm text-gray-500">No texts match.</p>
        )}
      </Card>

      {pageCount > 1 ? (
        <div className="mt-4 flex items-center justify-between text-sm">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span className="text-gray-500">
            Page {page} of {pageCount}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}

      {dirtyCount ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur md:left-56">
          <div className="flex items-center justify-end gap-3">
            <span className="text-sm text-gray-700">{dirtyCount} unsaved change(s)</span>
            <Button variant="secondary" size="sm" onClick={() => setDrafts({})}>
              Discard
            </Button>
            <Button size="sm" onClick={saveAll} loading={save.isPending}>
              Save all
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
