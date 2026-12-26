"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { usePlatformAdminControllerOrgRestaurants } from "@/api/generated/endpoints/platform/platform";
import { usePlatformFiscalConfigControllerBranches } from "@/api/generated/endpoints/platform-fiscal-config/platform-fiscal-config";
import type { PlatformBranchResponse, RestaurantWithHallsResponse } from "@/api/generated/model";
import { Button, Card, CardBody, CardHeader, Field, Select } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { toList } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";
import {
  downloadMenuTemplate,
  useMenuImport,
  type MenuImportAction,
  type MenuImportResult,
  type MenuImportStrategy,
} from "@/lib/menu-import-api";

/**
 * MENU-UPLOAD-1 — upload a menu price list (.xlsx / .csv) into an organization's
 * restaurant branches. Preview first (nothing is written), then apply.
 */

const ACTION_STYLE: Record<MenuImportAction, string> = {
  CREATE: "bg-green-100 text-green-800",
  UPDATE: "bg-blue-100 text-blue-800",
  UNCHANGED: "bg-gray-100 text-gray-600",
  SKIP: "bg-yellow-100 text-yellow-800",
  ERROR: "bg-red-100 text-red-800",
};

const ACTION_LABEL: Record<MenuImportAction, string> = {
  CREATE: "New",
  UPDATE: "Update",
  UNCHANGED: "No change",
  SKIP: "Skipped",
  ERROR: "Error",
};

/** Menu prices are whole drams for AMD (matches the restaurant admin). */
function menuDecimals(currency: string): number {
  if (currency.toUpperCase() === "AMD") return 0;
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

function formatPrice(minor: number | null, currency: string): string {
  if (minor == null) return "—";
  const d = menuDecimals(currency);
  return `${(minor / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })} ${currency}`;
}

export function MenuImportPanel({ orgId }: { orgId: string }) {
  const user = useAuthStore((s) => s.platformUser);
  const canManage = can(user, "organizations.manage");
  const toast = useToast();
  const importMenu = useMenuImport(orgId);
  const fileRef = useRef<HTMLInputElement>(null);

  const restaurantsQuery = usePlatformAdminControllerOrgRestaurants(orgId);
  const restaurants = useMemo(
    () => toList<RestaurantWithHallsResponse>(restaurantsQuery.data).items,
    [restaurantsQuery.data],
  );

  const [restaurantId, setRestaurantId] = useState("");
  const [allBranches, setAllBranches] = useState(true);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [strategy, setStrategy] = useState<MenuImportStrategy>("OVERWRITE");
  const [result, setResult] = useState<MenuImportResult | null>(null);
  const [activeBranch, setActiveBranch] = useState<string | null>(null);
  const [onlyChanges, setOnlyChanges] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    const only = restaurants.length === 1 ? restaurants[0] : undefined;
    if (!restaurantId && only) setRestaurantId(only.id);
  }, [restaurants, restaurantId]);

  const branchesQuery = usePlatformFiscalConfigControllerBranches(restaurantId, {
    query: { enabled: !!restaurantId },
  });
  const branches = useMemo(
    () => toList<PlatformBranchResponse>(branchesQuery.data).items,
    [branchesQuery.data],
  );

  const restaurant = restaurants.find((r) => r.id === restaurantId);
  const busy = importMenu.isPending;
  const targetReady = !!restaurantId && (allBranches || branchIds.length > 0);

  function resetPreview() {
    setResult(null);
    setError(null);
    setActiveBranch(null);
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    setFile(e.target.files?.[0] ?? null);
    resetPreview();
  }

  function toggleBranch(id: string) {
    setBranchIds((prev) => (prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]));
    resetPreview();
  }

  async function run(mode: "DRY_RUN" | "APPLY") {
    if (!file || !targetReady) return;
    setError(null);
    try {
      const res = await importMenu.mutateAsync({
        file,
        restaurantId,
        branchIds: allBranches ? "ALL" : branchIds,
        mode,
        conflictStrategy: strategy,
      });
      if (mode === "APPLY") {
        if (res.applied) {
          const created = res.branches.reduce((n, b) => n + b.summary.toCreate, 0);
          const updated = res.branches.reduce((n, b) => n + b.summary.toUpdate, 0);
          toast.success(
            "Menu uploaded",
            `${created} new, ${updated} updated across ${res.branches.length} branch(es).`,
          );
          resetPreview();
          setFile(null);
          if (fileRef.current) fileRef.current.value = "";
          return;
        }
        toast.error("Nothing was saved", "Some rows have errors. Fix the file and preview again.");
      }
      setResult(res);
      setActiveBranch(res.branches[0]?.branchId ?? null);
    } catch (err) {
      setError(getErrorMessage(err, mode === "APPLY" ? "Upload failed" : "Preview failed"));
    } finally {
      setConfirmOpen(false);
    }
  }

  const totals = useMemo(() => {
    const t = { toCreate: 0, toUpdate: 0, errors: 0 };
    for (const b of result?.branches ?? []) {
      t.toCreate += b.summary.toCreate;
      t.toUpdate += b.summary.toUpdate;
      t.errors += b.summary.errors;
    }
    return t;
  }, [result]);

  const canApply =
    !!result &&
    !result.applied &&
    totals.errors === 0 &&
    totals.toCreate + totals.toUpdate > 0 &&
    !busy;
  const branch = result?.branches.find((b) => b.branchId === activeBranch) ?? result?.branches[0];
  const rows = (branch?.rows ?? []).filter(
    (r) => !onlyChanges || (r.action !== "UNCHANGED" && r.action !== "SKIP"),
  );

  if (!canManage) return null;

  return (
    <Card>
      <CardHeader
        title="Menu upload"
        action={
          <Button variant="secondary" size="sm" onClick={downloadMenuTemplate}>
            Download template
          </Button>
        }
      />
      <CardBody className="space-y-4">
        <p className="text-sm text-gray-600">
          Upload an Excel (.xlsx) or CSV file with the menu: <b>category</b>, <b>name</b> and{" "}
          <b>price</b> are the main columns. Items are matched by <b>code</b> if given, otherwise by
          name. Missing categories are created. Empty cells keep the current value, so a file with
          only name and price just updates prices. Modifiers, recipes and photos are not changed.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Restaurant" htmlFor="menu-import-restaurant" required>
            <Select
              id="menu-import-restaurant"
              value={restaurantId}
              disabled={busy}
              onChange={(e) => {
                setRestaurantId(e.target.value);
                setBranchIds([]);
                setAllBranches(true);
                resetPreview();
              }}
            >
              <option value="">Choose a restaurant…</option>
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.currency})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Branches" required>
            {!restaurantId ? (
              <p className="text-sm text-gray-400">Choose a restaurant first.</p>
            ) : branchesQuery.isLoading ? (
              <p className="text-sm text-gray-400">Loading branches…</p>
            ) : (
              <div className="space-y-1">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={allBranches}
                    disabled={busy}
                    onChange={(e) => {
                      setAllBranches(e.target.checked);
                      resetPreview();
                    }}
                  />
                  All branches ({branches.length})
                </label>
                {!allBranches
                  ? branches.map((b) => (
                      <label
                        key={b.id}
                        className="flex items-center gap-2 pl-5 text-sm text-gray-700"
                      >
                        <input
                          type="checkbox"
                          checked={branchIds.includes(b.id)}
                          disabled={busy}
                          onChange={() => toggleBranch(b.id)}
                        />
                        {b.name}
                        {b.isDefault ? (
                          <span className="text-xs text-gray-400">default</span>
                        ) : null}
                      </label>
                    ))
                  : null}
              </div>
            )}
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            Choose file
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="hidden"
            onChange={onFile}
          />
          <span className="text-xs text-gray-500">{file ? file.name : "No file chosen"}</span>
        </div>

        <fieldset className="flex flex-wrap gap-4">
          {(
            [
              ["OVERWRITE", "Add new items and update existing ones"],
              ["SKIP", "Only add new items"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="inline-flex items-center gap-2 text-sm text-gray-700">
              <input
                type="radio"
                name="menu-import-strategy"
                checked={strategy === value}
                disabled={busy}
                onChange={() => {
                  setStrategy(value);
                  resetPreview();
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>

        <div className="flex items-center gap-2 border-t border-gray-100 pt-4">
          <Button
            onClick={() => run("DRY_RUN")}
            loading={busy && !confirmOpen}
            disabled={!file || !targetReady || busy}
          >
            Preview
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(true)} disabled={!canApply}>
            Apply
          </Button>
          {result && totals.errors > 0 ? (
            <span className="text-sm text-red-700">
              {totals.errors} row(s) with errors. Fix the file and preview again.
            </span>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        ) : null}

        {result && branch ? (
          <div className="space-y-3">
            {result.branches.length > 1 ? (
              <div className="flex flex-wrap gap-2">
                {result.branches.map((b) => (
                  <button
                    key={b.branchId}
                    type="button"
                    onClick={() => setActiveBranch(b.branchId)}
                    className={
                      "rounded-md border px-3 py-1 text-sm " +
                      (b.branchId === branch.branchId
                        ? "border-brand-600 bg-brand-50 text-brand-700"
                        : "border-gray-200 text-gray-600 hover:bg-gray-50")
                    }
                  >
                    {b.branchName}
                    {b.summary.errors > 0 ? <span className="ml-1 text-red-600">●</span> : null}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              <Stat label="Rows" value={branch.summary.total} />
              <Stat label="New" value={branch.summary.toCreate} tone="text-green-700" />
              <Stat label="Update" value={branch.summary.toUpdate} tone="text-blue-700" />
              <Stat label="No change" value={branch.summary.unchanged} />
              <Stat label="Skipped" value={branch.summary.skipped} tone="text-yellow-700" />
              <Stat
                label="Errors"
                value={branch.summary.errors}
                tone={branch.summary.errors ? "text-red-700" : undefined}
              />
            </div>

            {branch.newCategories.length > 0 ? (
              <p className="text-sm text-gray-600">
                New categories: <b>{branch.newCategories.join(", ")}</b>
              </p>
            ) : null}

            <label className="inline-flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={onlyChanges}
                onChange={(e) => setOnlyChanges(e.target.checked)}
              />
              Show only changes and errors
            </label>

            <div className="max-h-96 overflow-auto rounded-md border border-gray-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-gray-50 text-left text-xs font-medium text-gray-500">
                  <tr>
                    <th className="w-12 px-3 py-2">Line</th>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="w-24 px-3 py-2">Action</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-gray-400">
                        Nothing to show.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, i) => (
                      <tr key={`${r.line}-${i}`} className="align-top">
                        <td className="px-3 py-2 font-mono text-xs text-gray-500">{r.line}</td>
                        <td className="px-3 py-2">
                          <div className="text-gray-900">{r.name || "—"}</div>
                          {r.code ? (
                            <div className="font-mono text-xs text-gray-400">{r.code}</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-gray-700">{r.category ?? "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {r.previousPriceAmount != null &&
                          r.previousPriceAmount !== r.priceAmount ? (
                            <span className="mr-1 text-xs text-gray-400 line-through">
                              {formatPrice(r.previousPriceAmount, result.currency)}
                            </span>
                          ) : null}
                          {formatPrice(r.priceAmount, result.currency)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium " +
                              ACTION_STYLE[r.action]
                            }
                          >
                            {ACTION_LABEL[r.action]}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-gray-600">
                          {r.action === "UPDATE" && r.changes.length ? (
                            <div>Changes: {r.changes.join(", ")}</div>
                          ) : null}
                          {r.messages.map((m, j) => (
                            <div
                              key={j}
                              className={r.action === "ERROR" ? "text-red-700" : undefined}
                            >
                              {m.detail}
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </CardBody>

      <ConfirmDialog
        open={confirmOpen}
        title="Apply menu upload?"
        message={`${totals.toCreate} new and ${totals.toUpdate} updated item(s) will be saved to ${
          result?.branches.length ?? 0
        } branch(es) of ${restaurant?.name ?? "the restaurant"}. Staff and guests see the new prices right away.`}
        confirmLabel="Apply"
        tone="primary"
        loading={busy}
        onConfirm={() => run("APPLY")}
        onCancel={() => setConfirmOpen(false)}
      />
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-center">
      <div className={"text-lg font-semibold " + (tone ?? "text-gray-800")}>{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );
}
