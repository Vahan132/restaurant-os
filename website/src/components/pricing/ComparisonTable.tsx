import { Fragment } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { MODULE_GROUPS, KNOWN_MODULES, type PlanPackage } from "@/lib/plans";

const KNOWN_COPY = new Set(["start", "pro", "chain"]);

function Mark({ on, label }: { on: boolean; label: { included: string; notIncluded: string } }) {
  return on ? (
    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-terracotta-soft text-terracotta-ink">
      <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" fill="none" aria-hidden>
        <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="sr-only">{label.included}</span>
    </span>
  ) : (
    <span className="inline-flex text-line" aria-label={label.notIncluded}>
      <svg viewBox="0 0 12 12" className="h-4 w-4" fill="none" aria-hidden>
        <path d="M3 6h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Rows come from the live plans' enabledModules, so the table always matches Platform Admin. */
export function ComparisonTable({ packages }: { packages: PlanPackage[] }) {
  const t = useTranslations("plans");
  const label = { included: t("comparison.included"), notIncluded: t("comparison.notIncluded") };
  const nameOf = (p: PlanPackage) => (KNOWN_COPY.has(p.id) ? t(`packages.${p.id}.name`) : p.name);

  const used = new Set(packages.flatMap((p) => p.modules));
  const groups = MODULE_GROUPS.map((g) => ({ ...g, codes: g.codes.filter((c) => used.has(c)) })).filter(
    (g) => g.codes.length,
  );
  const others = [...used].filter((c) => !KNOWN_MODULES.has(c));
  if (others.length) groups.push({ key: "other", codes: others });

  return (
    <div className="-mx-6 overflow-x-auto px-6 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left">
        <caption className="sr-only">{t("comparison.caption")}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-2/5 px-3 pb-4 align-bottom sm:px-4">
              <span className="text-sm font-semibold text-muted">{t("comparison.header")}</span>
            </th>
            {packages.map((p) => (
              <th key={p.id} scope="col" className="px-3 pb-4 text-center align-bottom sm:px-4">
                <span className={cn("font-display text-lg", p.id === "pro" ? "text-terracotta-ink" : "text-ink")}>
                  {nameOf(p)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="border-b border-line px-3 py-3 text-left text-sm font-normal text-ink-soft sm:px-4">
              {t("comparison.rows.branches")}
            </th>
            {packages.map((p) => (
              <td key={p.id} className="border-b border-line px-3 py-3 text-center text-sm font-medium text-ink-soft sm:px-4">
                {p.maxBranches > 1 ? t("comparison.upTo", { n: p.maxBranches }) : "1"}
              </td>
            ))}
          </tr>
          {groups.map((group) => (
            <Fragment key={group.key}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={packages.length + 1}
                  className="px-3 pb-2 pt-7 text-2xs font-semibold uppercase tracking-eyebrow text-terracotta-ink sm:px-4"
                >
                  {t(`comparison.groups.${group.key}`)}
                </th>
              </tr>
              {group.codes.map((code, ri) => (
                <tr key={code} className={cn(ri % 2 === 1 && "bg-sand/40")}>
                  <th scope="row" className="rounded-l-md border-b border-line px-3 py-3 text-left text-sm font-normal text-ink-soft sm:px-4">
                    {KNOWN_MODULES.has(code) ? t(`modules.${code}`) : code.replaceAll("_", " ").toLowerCase()}
                  </th>
                  {packages.map((p) => (
                    <td key={p.id} className="border-b border-line px-3 py-3 text-center last:rounded-r-md sm:px-4">
                      <Mark on={p.modules.includes(code)} label={label} />
                    </td>
                  ))}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
