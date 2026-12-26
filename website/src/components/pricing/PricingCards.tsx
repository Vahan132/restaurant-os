"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { PlanPackage } from "@/lib/plans";
import { annualSavingPercent, formatPlanPrice } from "@/lib/plan-format";

type Billing = "month" | "year";

const KNOWN_COPY = new Set(["start", "pro", "chain"]);
const POPULAR = "pro";
/** How many module bullets a card shows before "+N more". */
const MAX_BULLETS = 7;

function Check() {
  return (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-soft text-terracotta-ink">
      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" aria-hidden>
        <path d="M2.5 6.2 5 8.5l4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function PricingCards({
  packages,
  knownModules,
}: {
  packages: PlanPackage[];
  knownModules: string[];
}) {
  const t = useTranslations("plans");
  const locale = useLocale();
  const hasAnnual = packages.some((p) => p.annual);
  const [billing, setBilling] = useState<Billing>("month");
  const known = useMemo(() => new Set(knownModules), [knownModules]);

  const bestSaving = Math.max(
    0,
    ...packages.map((p) =>
      p.monthly && p.annual ? annualSavingPercent(p.monthly.amount, p.annual.amount) : 0,
    ),
  );

  const nameOf = (p: PlanPackage) => (KNOWN_COPY.has(p.id) ? t(`packages.${p.id}.name`) : p.name);
  const moduleLabel = (code: string) => (known.has(code) ? t(`modules.${code}`) : code.replaceAll("_", " ").toLowerCase());

  return (
    <div className="flex flex-col items-center gap-10">
      {hasAnnual ? (
        <div
          role="radiogroup"
          aria-label={t("billing.label")}
          className="inline-flex flex-wrap items-center justify-center gap-1 rounded-pill border border-line bg-paper p-1 shadow-xs"
        >
          {(["month", "year"] as const).map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={billing === b}
              onClick={() => setBilling(b)}
              className={cn(
                "inline-flex items-center gap-2 rounded-pill px-5 py-2 text-sm font-semibold transition-colors",
                billing === b ? "bg-ink text-cream" : "text-ink-soft hover:bg-sand/70",
              )}
            >
              {t(b === "month" ? "billing.monthly" : "billing.annual")}
              {b === "year" && bestSaving > 0 ? (
                <span
                  className={cn(
                    "rounded-pill px-2 py-0.5 text-2xs",
                    billing === b ? "bg-saffron text-ink" : "bg-sage-soft text-sage-deep",
                  )}
                >
                  {t("billing.save", { percent: bestSaving })}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          "grid w-full items-stretch gap-6",
          packages.length >= 3 ? "lg:grid-cols-3" : packages.length === 2 ? "md:grid-cols-2 max-w-4xl" : "max-w-md",
        )}
      >
        {packages.map((p, i) => {
          const price = (billing === "year" ? p.annual : p.monthly) ?? p.monthly ?? p.annual;
          const interval: Billing = price === p.annual ? "year" : "month";
          const popular = p.id === POPULAR;
          const prev = i > 0 ? packages[i - 1] : null;
          const prevSet = new Set(prev?.modules ?? []);
          const extra = prev ? p.modules.filter((m) => !prevSet.has(m)) : p.modules;
          const shown = extra.slice(0, MAX_BULLETS);
          const more = extra.length - shown.length;
          const saving =
            interval === "year" && p.monthly && p.annual
              ? annualSavingPercent(p.monthly.amount, p.annual.amount)
              : 0;
          const signupCode = price?.planCode ?? p.id;

          return (
            <div
              key={p.id}
              className={cn(
                "relative flex h-full min-w-0 flex-col rounded-2xl border p-7 sm:p-8",
                popular
                  ? "border-ink bg-ink text-cream shadow-lg"
                  : "border-line bg-paper shadow-sm",
              )}
            >
              {popular ? (
                <span className="absolute -top-3 left-7 rounded-pill bg-saffron px-3 py-1 text-2xs font-semibold uppercase tracking-eyebrow text-ink shadow-sm">
                  {t("popularBadge")}
                </span>
              ) : null}

              <h3 className={cn("font-display text-2xl leading-[1.2]", popular ? "text-cream" : "text-ink")}>
                {nameOf(p)}
              </h3>
              {KNOWN_COPY.has(p.id) ? (
                <p className={cn("mt-2 text-pretty text-sm", popular ? "text-cream/70" : "text-muted")}>
                  {t(`packages.${p.id}.tagline`)}
                </p>
              ) : null}

              <div className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                {price && price.amount > 0 ? (
                  <>
                    <span className="whitespace-nowrap font-display text-[2.5rem] leading-none">
                      {formatPlanPrice(price.amount, price.currency, locale)}
                    </span>
                    <span className={cn("text-sm", popular ? "text-cream/70" : "text-muted")}>
                      {t(p.perBranch ? "perBranchSuffix" : "priceSuffix", { interval })}
                    </span>
                  </>
                ) : (
                  <span className="font-display text-[2.5rem] leading-none">{t("free")}</span>
                )}
              </div>
              <p className={cn("mt-2 min-h-5 text-sm", popular ? "text-saffron" : "text-sage-deep")}>
                {saving > 0
                  ? t("billing.saveLong", { percent: saving })
                  : interval === "month" && p.annual && p.annual.amount > 0
                    ? t("billing.annualAvailable")
                    : " "}
              </p>

              <p className={cn("mt-4 text-sm font-medium", popular ? "text-cream/90" : "text-ink-soft")}>
                {p.maxBranches > 1 ? t("limits.multi", { n: p.maxBranches }) : t("limits.single")}
              </p>

              <ButtonLink
                href={`/signup?plan=${encodeURIComponent(signupCode)}`}
                variant={popular ? "primary" : "secondary"}
                size="md"
                className="mt-6 w-full text-center"
              >
                {KNOWN_COPY.has(p.id) ? t(`packages.${p.id}.cta`) : t("ctaGeneric")}
              </ButtonLink>

              <div className={cn("mt-7 border-t pt-6", popular ? "border-cream/15" : "border-line")}>
                <p className={cn("mb-4 text-sm font-semibold", popular ? "text-cream" : "text-ink")}>
                  {prev ? t("everythingIn", { plan: nameOf(prev) }) : t("included")}
                </p>
                <ul className="flex flex-col gap-3">
                  {shown.map((code) => (
                    <li key={code} className={cn("flex items-start gap-3 text-sm", popular ? "text-cream/85" : "text-ink-soft")}>
                      <Check />
                      <span className="min-w-0 break-words">{moduleLabel(code)}</span>
                    </li>
                  ))}
                  {more > 0 ? (
                    <li>
                      <a href="#compare" className={cn("text-sm font-semibold underline-offset-4 hover:underline", popular ? "text-saffron" : "text-terracotta-ink")}>
                        {t("moreModules", { n: more })}
                      </a>
                    </li>
                  ) : null}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
