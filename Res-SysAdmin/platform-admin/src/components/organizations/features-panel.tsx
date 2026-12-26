"use client";

import { useMemo } from "react";
import { Card, CardBody, CardHeader, ErrorState, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  useFeatureCatalog,
  useOrganizationFeatures,
  useSetOrganizationFeatures,
  BUSINESS_TYPE_LABELS,
  FEATURE_APP_LABELS,
  type BusinessType,
  type FeatureDefinition,
  type OrganizationFeatureRow,
} from "@/lib/features-api";
import { getErrorMessage } from "@/lib/errors";

type Choice = "plan" | "on" | "off";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "plan", label: "Plan" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

/** APPFN-1: a per-app function is not sold by plan — just on or off. */
const APP_CHOICES: { value: Choice; label: string }[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

function choiceOf(row: OrganizationFeatureRow): Choice {
  if (row.override === true) return "on";
  if (row.override === false) return "off";
  return "plan";
}

/**
 * FEATURES-1 — per-account feature switches. "Plan" follows the subscription
 * plan; On/Off force the feature for this account only. Takes effect within
 * ~30 seconds in every app (and on the local hub after its next sync).
 */
export function FeaturesPanel({ orgId }: { orgId: string }) {
  const toast = useToast();
  const catalog = useFeatureCatalog();
  const state = useOrganizationFeatures(orgId);
  const save = useSetOrganizationFeatures(orgId);

  const groups = useMemo(() => {
    const byGroup = new Map<string, FeatureDefinition[]>();
    for (const f of catalog.data?.features ?? []) {
      if (f.app) continue; // listed per app below
      byGroup.set(f.group, [...(byGroup.get(f.group) ?? []), f]);
    }
    return [...byGroup.entries()];
  }, [catalog.data]);

  /** APPFN-1 — functions of one app, grouped by app in the label order. */
  const appGroups = useMemo(() => {
    const byApp = new Map<string, FeatureDefinition[]>();
    for (const f of catalog.data?.features ?? []) {
      if (!f.app) continue;
      byApp.set(f.app, [...(byApp.get(f.app) ?? []), f]);
    }
    const order = Object.keys(FEATURE_APP_LABELS);
    return [...byApp.entries()].sort(
      (a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99),
    );
  }, [catalog.data]);

  const rows = useMemo(
    () => new Map((state.data?.features ?? []).map((r) => [r.code, r])),
    [state.data],
  );

  async function setChoice(code: string, choice: Choice) {
    const value = choice === "plan" ? null : choice === "on";
    try {
      await save.mutateAsync({ overrides: { [code]: value } });
    } catch (err) {
      toast.error("Couldn't change the feature", getErrorMessage(err));
    }
  }

  async function setType(businessType: BusinessType) {
    try {
      await save.mutateAsync({ businessType });
    } catch (err) {
      toast.error("Couldn't change the business type", getErrorMessage(err));
    }
  }

  const enabledCount = state.data?.features.filter((r) => r.enabled).length ?? 0;
  const total = state.data?.features.length ?? 0;

  return (
    <Card>
      <CardHeader
        title="Features"
        action={
          state.data ? (
            <span className="text-xs text-gray-500">
              {enabledCount} of {total} on · plan: {state.data.planName ?? "none"}
            </span>
          ) : null
        }
      />
      <CardBody className="space-y-5">
        {catalog.isError || state.isError ? (
          <ErrorState
            message={getErrorMessage(catalog.error ?? state.error)}
            onRetry={() => {
              void catalog.refetch();
              void state.refetch();
            }}
          />
        ) : catalog.isLoading || state.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            <p className="text-xs text-gray-500">
              <b>Plan</b> follows the account&apos;s subscription plan; <b>On</b>/<b>Off</b> force the
              feature for this account only. A feature that is off is hidden in admin, POS, kitchen,
              QR menu and the mobile apps, and the API refuses it. Core features (POS, orders, tables,
              menu, payments, staff) are always on.
            </p>
            <div className="flex flex-wrap items-center gap-3 rounded-md bg-gray-50 px-3 py-2">
              <span className="text-sm font-medium text-gray-700">Type of business</span>
              <select
                className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm"
                value={state.data?.businessType ?? "RESTAURANT"}
                disabled={save.isPending}
                onChange={(e) => void setType(e.target.value as BusinessType)}
              >
                {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((b) => (
                  <option key={b} value={b}>
                    {BUSINESS_TYPE_LABELS[b]}
                  </option>
                ))}
              </select>
              <span className="text-xs text-gray-500">
                Sets wording, the POS home and default features (restaurants and bars start without
                Rooms). The plan still limits; On/Off below still wins.
              </span>
            </div>
            {groups.map(([group, defs]) => (
              <div key={group}>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {group}
                </h4>
                <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                  {defs.map((f) => {
                    const row = rows.get(f.code);
                    if (!row) return null;
                    return (
                      <FeatureRow
                        key={f.code}
                        def={f}
                        row={row}
                        choices={CHOICES}
                        current={choiceOf(row)}
                        disabled={save.isPending}
                        note={`plan: ${row.inPlan ? "included" : "not included"}${
                          row.inPlan && row.typeDefault === false ? " · off for this business type" : ""
                        }`}
                        onChoose={(c) => void setChoice(f.code, c)}
                      />
                    );
                  })}
                </ul>
              </div>
            ))}

            {appGroups.length > 0 ? (
              <div className="border-t border-gray-200 pt-4">
                <h3 className="text-sm font-semibold text-gray-900">Functions by app</h3>
                <p className="mb-3 mt-1 text-xs text-gray-500">
                  Single functions inside an app. They are not part of a plan: each is on until you
                  switch it off for this account.
                </p>
                <div className="space-y-4">
                  {appGroups.map(([app, defs]) => (
                    <div key={app} data-testid={`app-functions-${app}`}>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                        {FEATURE_APP_LABELS[app] ?? app}
                      </h4>
                      <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
                        {defs.map((f) => {
                          const row = rows.get(f.code);
                          if (!row) return null;
                          return (
                            <FeatureRow
                              key={f.code}
                              def={f}
                              row={row}
                              choices={APP_CHOICES}
                              current={row.enabled ? "on" : "off"}
                              disabled={save.isPending}
                              // "On" is the default, so it clears the override.
                              onChoose={(c) => void setChoice(f.code, c === "off" ? "off" : "plan")}
                            />
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function FeatureRow({
  def: f,
  row,
  choices,
  current,
  disabled,
  note,
  onChoose,
}: {
  def: FeatureDefinition;
  row: OrganizationFeatureRow;
  choices: { value: Choice; label: string }[];
  current: Choice;
  disabled: boolean;
  /** Muted text after the description (plan / business-type hints). */
  note?: string;
  onChoose: (choice: Choice) => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2.5">
      <span
        className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.enabled ? "bg-green-500" : "bg-gray-300"}`}
        title={row.enabled ? "On for this account" : "Off for this account"}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-900">
          {f.name}
          <span className="ml-2 text-xs font-normal text-gray-400">{f.code}</span>
        </p>
        <p className="text-xs text-gray-500">
          {f.description}
          {note ? <span className="text-gray-400"> · {note}</span> : null}
        </p>
      </div>
      <div className="inline-flex overflow-hidden rounded-md border border-gray-300">
        {choices.map((c) => (
          <button
            key={c.value}
            type="button"
            disabled={disabled}
            onClick={() => current !== c.value && onChoose(c.value)}
            className={`px-3 py-1 text-xs font-medium transition-colors ${
              current === c.value
                ? c.value === "off"
                  ? "bg-red-600 text-white"
                  : c.value === "on"
                    ? "bg-green-600 text-white"
                    : "bg-gray-800 text-white"
                : "bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </li>
  );
}
