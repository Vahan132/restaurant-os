"use client";

import { useMemo, useState } from "react";
import { usePlatformCatalogItemsControllerList } from "@/api/generated/endpoints/platform-catalog-items/platform-catalog-items";
import { usePlatformCatalogTaxonomyControllerGet } from "@/api/generated/endpoints/platform-catalog-taxonomy/platform-catalog-taxonomy";
import type { CatalogItemResponse } from "@/api/generated/model/catalogItemResponse";
import { Pagination } from "@/components/ui/pagination";
import { toList } from "@/lib/format";
import { PageHeader } from "@/components/layout/app-shell";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Spinner,
  StatusBadge,
} from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { STRINGS } from "@/components/platform-catalog/strings";
import { CatalogImportPanel } from "@/components/platform-catalog/catalog-import-panel";
import { CatalogItemDialog } from "@/components/platform-catalog/item-dialog";
import { CatalogCategoriesDialog } from "@/components/platform-catalog/categories-dialog";
import { useAiSettings, useTranslateTexts } from "@/lib/ai-content-api";
import {
  CATALOG_NAME_CONTEXT,
  type CatalogCategory,
  patchCatalogItem,
  useArchiveCatalogItem,
  useRefreshCatalog,
} from "@/lib/catalog-api";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";

const PAGE_SIZE = 50;

/** CATALOG-UNIT-1 (field newer than the generated client). */
const UNIT_LABEL: Record<string, string> = { GRAM: "g", MILLILITER: "ml", PIECE: "pcs" };

const SCRIPT: Record<"ru" | "hy", RegExp> = { ru: /[Ѐ-ӿ]/, hy: /[Ա-֏]/ };

/**
 * A Russian/Armenian name still needs translating when it is empty, the same as
 * the English one, or not written in that language's alphabet at all.
 */
function needsTranslation(item: CatalogItemResponse, lang: "ru" | "hy"): boolean {
  const v = (lang === "ru" ? item.nameRu : item.nameHy).trim();
  if (!v) return true;
  if (v.toLowerCase() === item.nameEn.trim().toLowerCase()) return true;
  return !SCRIPT[lang].test(v);
}

export function CatalogManager() {
  const toast = useToast();
  const me = useAuthStore((s) => s.platformUser);
  const canEdit = can(me, "catalog.manage");
  const ai = useAiSettings();
  const aiReady = Boolean(ai.data?.ready);
  const translate = useTranslateTexts();
  const archive = useArchiveCatalogItem();
  const refresh = useRefreshCatalog();

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<{ open: boolean; item: CatalogItemResponse | null }>({
    open: false,
    item: null,
  });
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ replace: boolean } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const q = search.trim();
  // The API returns a PAGED list ({ items, pagination } after the client unwraps
  // the envelope) — not a bare array — so read it through toList().
  const { data, isLoading, isError, error, refetch } = usePlatformCatalogItemsControllerList({
    page,
    limit: PAGE_SIZE,
    ...(q ? { q } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(showArchived ? { includeArchived: true } : {}),
  });
  const list = useMemo(() => toList<CatalogItemResponse>(data), [data]);
  const items = list.items;

  const taxonomy = usePlatformCatalogTaxonomyControllerGet();
  const categories = useMemo(
    () =>
      [...((taxonomy.data?.categories ?? []) as CatalogCategory[])].sort(
        (a, b) => a.position - b.position,
      ),
    [taxonomy.data],
  );
  const categoryLabel = useMemo(
    () => new Map(categories.map((c) => [c.id, c.labelEn] as const)),
    [categories],
  );
  const filtered = Boolean(q || categoryId);

  const resetPage = () => {
    setPage(1);
    setSelected(new Set());
  };
  const pageNeeding = items.filter((i) => needsTranslation(i, "ru") || needsTranslation(i, "hy"));
  const allOnPage = items.length > 0 && items.every((i) => selected.has(i.id));

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(replace: boolean) {
    const chosen = items.filter((i) => selected.has(i.id) && i.nameEn.trim());
    if (!chosen.length) return;
    setBulkBusy(true);
    try {
      const r = await translate.mutateAsync({
        sourceLocale: "en",
        targetLocales: ["ru", "hy"],
        texts: Object.fromEntries(chosen.map((i) => [i.id, i.nameEn])),
        context: CATALOG_NAME_CONTEXT,
      });
      const patches = chosen
        .map((i) => {
          const t = r.translations[i.id] ?? {};
          const data: { nameRu?: string; nameHy?: string } = {};
          if (t.ru && (replace || needsTranslation(i, "ru")) && t.ru !== i.nameRu)
            data.nameRu = t.ru;
          if (t.hy && (replace || needsTranslation(i, "hy")) && t.hy !== i.nameHy)
            data.nameHy = t.hy;
          return { id: i.id, data };
        })
        .filter((p) => Object.keys(p.data).length > 0);

      let failed = 0;
      for (let k = 0; k < patches.length; k += 5) {
        const results = await Promise.allSettled(
          patches.slice(k, k + 5).map((p) => patchCatalogItem(p.id, p.data)),
        );
        failed += results.filter((x) => x.status === "rejected").length;
      }
      await refresh();
      setSelected(new Set());
      const updated = patches.length - failed;
      if (failed || r.errors.length) {
        toast.error(
          `Updated ${updated} item(s); ${failed + r.errors.length} problem(s)`,
          r.errors
            .slice(0, 2)
            .map((e) => e.message)
            .join(" ") || undefined,
        );
      } else {
        toast.success(
          updated ? `Translated ${updated} item(s)` : "Nothing to change",
          updated ? undefined : "Their Russian and Armenian names were already filled in.",
        );
      }
    } catch (err) {
      toast.error("Translation failed", getErrorMessage(err));
    } finally {
      setBulkBusy(false);
      setBulk(null);
    }
  }

  async function toggleArchive(item: CatalogItemResponse) {
    const restore = item.status === "ARCHIVED";
    try {
      await archive.mutateAsync({ id: item.id, restore });
      toast.success(
        restore ? "Item restored" : "Item archived",
        restore ? undefined : "Restaurants that use it keep it.",
      );
    } catch (err) {
      toast.error("Could not update the item", getErrorMessage(err));
    }
  }

  return (
    <div>
      <PageHeader
        title={STRINGS.title}
        description={STRINGS.description}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              Categories
            </Button>
            {canEdit ? (
              <>
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  {STRINGS.importCsv}
                </Button>
                <Button onClick={() => setEditing({ open: true, item: null })}>Add item</Button>
              </>
            ) : null}
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="w-full max-w-sm">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
            placeholder={STRINGS.searchPlaceholder}
          />
        </div>
        <div className="w-full max-w-xs">
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              resetPage();
            }}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.labelEn} · {c.labelRu} · {c.labelHy}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => {
              setShowArchived(e.target.checked);
              resetPage();
            }}
          />
          Show archived
        </label>
      </div>

      {canEdit && items.length ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm">
          <span className="text-gray-600">
            {selected.size ? `${selected.size} selected` : "Select items to translate"}
          </span>
          {pageNeeding.length ? (
            <button
              type="button"
              className="text-brand-700 hover:underline"
              onClick={() => setSelected(new Set(pageNeeding.map((i) => i.id)))}
            >
              Select {pageNeeding.length} needing translation on this page
            </button>
          ) : (
            <span className="text-xs text-green-700">Every item on this page is translated ✓</span>
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!selected.size || !aiReady || bulkBusy}
              loading={bulkBusy}
              title={aiReady ? undefined : "Set up translation in Platform Admin → AI first"}
              onClick={() => setBulk({ replace: false })}
            >
              ✨ Translate selected from EN
            </Button>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <Card>
          <div className="flex items-center justify-center gap-2 px-6 py-12 text-sm text-gray-500">
            <Spinner className="h-4 w-4" /> Loading…
          </div>
        </Card>
      ) : isError ? (
        <Card>
          <ErrorState
            message={getErrorMessage(error, STRINGS.loadError)}
            onRetry={() => refetch()}
          />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            title={filtered ? STRINGS.emptyFilteredTitle : STRINGS.emptyTitle}
            description={filtered ? STRINGS.emptyFilteredDescription : STRINGS.emptyDescription}
            action={
              filtered || !canEdit ? undefined : (
                <Button onClick={() => setEditing({ open: true, item: null })}>Add item</Button>
              )
            }
          />
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-100 text-left text-xs font-medium text-gray-500">
                <tr>
                  {canEdit ? (
                    <th className="w-8 px-4 py-2">
                      <input
                        type="checkbox"
                        aria-label="Select all on this page"
                        checked={allOnPage}
                        onChange={() =>
                          setSelected(allOnPage ? new Set() : new Set(items.map((i) => i.id)))
                        }
                      />
                    </th>
                  ) : null}
                  <th className="px-4 py-2">{STRINGS.colName}</th>
                  <th className="px-4 py-2">{STRINGS.colSlug}</th>
                  <th className="px-4 py-2">{STRINGS.colCategory}</th>
                  <th className="px-4 py-2">{STRINGS.colUnit}</th>
                  <th className="px-4 py-2">{STRINGS.colStatus}</th>
                  {canEdit ? <th className="px-4 py-2 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((item) => {
                  const missing = (["ru", "hy"] as const).filter((l) => needsTranslation(item, l));
                  const archived = item.status === "ARCHIVED";
                  return (
                    <tr key={item.id} className={archived ? "bg-gray-50 text-gray-500" : undefined}>
                      {canEdit ? (
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.nameEn}`}
                            checked={selected.has(item.id)}
                            onChange={() => toggle(item.id)}
                          />
                        </td>
                      ) : null}
                      <td className="px-4 py-2">
                        <div className="text-gray-900">{item.nameEn}</div>
                        <div className="text-xs text-gray-400">
                          {item.nameRu} · {item.nameHy}
                        </div>
                        {missing.length ? (
                          <div className="mt-0.5 text-[11px] text-yellow-700">
                            Needs translation: {missing.map((l) => l.toUpperCase()).join(", ")}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-gray-700">{item.slug}</td>
                      <td className="px-4 py-2 text-gray-600">
                        {item.categoryId
                          ? (categoryLabel.get(String(item.categoryId)) ?? String(item.categoryId))
                          : "—"}
                      </td>
                      <td className="px-4 py-2 text-gray-600">
                        {UNIT_LABEL[(item as { baseUnit?: string }).baseUnit ?? ""] ?? "—"}
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge status={item.status} />
                      </td>
                      {canEdit ? (
                        <td className="whitespace-nowrap px-4 py-2 text-right">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setEditing({ open: true, item })}
                          >
                            Edit
                          </Button>{" "}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => toggleArchive(item)}
                            disabled={archive.isPending}
                          >
                            {archived ? "Restore" : "Archive"}
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            itemCount={items.length}
            meta={list.pagination}
            onPageChange={(p) => {
              setPage(p);
              setSelected(new Set());
            }}
          />
        </Card>
      )}

      <CatalogImportPanel open={importing} onClose={() => setImporting(false)} />
      <CatalogItemDialog
        open={editing.open}
        item={editing.item}
        categories={categories}
        onClose={() => setEditing({ open: false, item: null })}
      />
      <CatalogCategoriesDialog
        open={categoriesOpen}
        categories={categories}
        canEdit={canEdit}
        onClose={() => setCategoriesOpen(false)}
      />
      {bulk ? (
        <ConfirmDialog
          open
          title={`Translate ${selected.size} item(s) with AI?`}
          message={
            <div className="space-y-3">
              <p>Their English names are translated into Russian and Armenian and saved.</p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={bulk.replace}
                  onChange={(e) => setBulk({ replace: e.target.checked })}
                />
                <span>
                  Also replace names that already look translated
                  <span className="block text-xs text-gray-500">
                    Off: only fills names that are empty, copied from English or in the wrong
                    alphabet.
                  </span>
                </span>
              </label>
            </div>
          }
          confirmLabel="Translate"
          loading={bulkBusy}
          onConfirm={() => runBulk(bulk.replace)}
          onCancel={() => setBulk(null)}
        />
      ) : null}
    </div>
  );
}
