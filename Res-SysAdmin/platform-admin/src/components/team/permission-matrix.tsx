"use client";

import type { PermissionSection } from "@/lib/team-api";

type Level = "none" | "view" | "manage";

function levelOf(permissions: string[], id: string): Level {
  if (permissions.includes(`${id}.manage`)) return "manage";
  if (permissions.includes(`${id}.view`)) return "view";
  return "none";
}

function withLevel(permissions: string[], id: string, level: Level): string[] {
  const rest = permissions.filter((p) => !p.startsWith(`${id}.`));
  if (level === "view") return [...rest, `${id}.view`];
  if (level === "manage") return [...rest, `${id}.view`, `${id}.manage`];
  return rest;
}

/** TEAM-1 — per-section No access / View / Manage picker. */
export function PermissionMatrix({
  sections,
  value,
  onChange,
  disabled,
}: {
  sections: PermissionSection[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const setAll = (level: Level) =>
    onChange(
      sections.reduce<string[]>(
        (acc, s) =>
          withLevel(
            acc,
            s.id,
            level === "manage" && !s.actions.includes("manage") ? "view" : level,
          ),
        [],
      ),
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-700">Permissions</p>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="text-brand-700 hover:underline"
            disabled={disabled}
            onClick={() => setAll("view")}
          >
            View everything
          </button>
          <button
            type="button"
            className="text-brand-700 hover:underline"
            disabled={disabled}
            onClick={() => setAll("manage")}
          >
            Manage everything
          </button>
          <button
            type="button"
            className="text-gray-500 hover:underline"
            disabled={disabled}
            onClick={() => setAll("none")}
          >
            Clear
          </button>
        </div>
      </div>
      <div className="divide-y divide-gray-100 rounded-md border border-gray-200">
        {sections.map((s) => {
          const level = levelOf(value, s.id);
          const options: Array<{ id: Level; label: string }> = [
            { id: "none", label: "No access" },
            { id: "view", label: "View" },
            ...(s.actions.includes("manage") ? [{ id: "manage" as Level, label: "Manage" }] : []),
          ];
          return (
            <div
              key={s.id}
              className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{s.label}</p>
                <p className="text-xs text-gray-500">{s.description}</p>
              </div>
              <div
                className="inline-flex shrink-0 overflow-hidden rounded-md border border-gray-300"
                role="radiogroup"
                aria-label={s.label}
              >
                {options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={level === o.id}
                    disabled={disabled}
                    onClick={() => onChange(withLevel(value, s.id, o.id))}
                    className={[
                      "px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed",
                      level === o.id
                        ? o.id === "none"
                          ? "bg-gray-700 text-white"
                          : "bg-brand-600 text-white"
                        : "bg-white text-gray-700 hover:bg-gray-50",
                    ].join(" ")}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Short summary for the team table, e.g. "Manage: Content · View: Plans, Users". */
export function summarizePermissions(sections: PermissionSection[], permissions: string[]): string {
  const manage = sections
    .filter((s) => levelOf(permissions, s.id) === "manage")
    .map((s) => s.label);
  const view = sections.filter((s) => levelOf(permissions, s.id) === "view").map((s) => s.label);
  const parts = [];
  if (manage.length) parts.push(`Manage: ${manage.join(", ")}`);
  if (view.length) parts.push(`View: ${view.join(", ")}`);
  return parts.join(" · ") || "No access yet";
}
