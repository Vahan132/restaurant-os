import { cache } from "react";

/**
 * PRICING-SYNC — the pricing page reads the LIVE plans that Platform Admin
 * edits (`GET /public/plans`), so a price or module change shows on the site
 * within about a minute (Next fetch cache, revalidated every 60 s).
 *
 * Plan rows carry one interval each, so a package is the pair
 * `<code>` (MONTH) + `<code>-annual` (YEAR). Any package Platform Admin adds
 * shows up automatically; known codes get marketing copy from the catalog,
 * unknown ones fall back to the plan name stored in the API.
 */

export const PLANS_REVALIDATE_SECONDS = 60;

export type ApiPlan = {
  code: string;
  name: string;
  priceAmount: number;
  currency: string;
  interval: string;
  features: {
    maxRestaurants?: number;
    maxBranchesPerRestaurant?: number;
    maxUsers?: number;
    enabledModules?: string[];
  } | null;
};

export type PlanPrice = { amount: number; currency: string; planCode: string };

export type PlanPackage = {
  /** Base code, e.g. "start". */
  id: string;
  /** API name of the monthly (or only) row — fallback label for unknown codes. */
  name: string;
  monthly: PlanPrice | null;
  annual: PlanPrice | null;
  modules: string[];
  maxBranches: number;
  /** Price is per branch (multi-branch package). */
  perBranch: boolean;
};

/** Display order for known packages; others follow by price. */
const KNOWN_ORDER = ["start", "pro", "chain"];

function apiBase(): string | null {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (internal) return internal.replace(/\/+$/, "");
  const pub = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (pub && /^https?:\/\//.test(pub)) return pub.replace(/\/+$/, "");
  return null;
}

function unwrap(body: unknown): ApiPlan[] {
  if (Array.isArray(body)) return body as ApiPlan[];
  const data = (body as { data?: unknown } | null)?.data;
  if (Array.isArray(data)) return data as ApiPlan[];
  return [];
}

const baseCode = (code: string) => code.replace(/[-_](annual|yearly|year)$/i, "");

/** Live packages, or `null` when the API can't be reached (e.g. during `next build`). */
export const getPlanPackages = cache(async (): Promise<PlanPackage[] | null> => {
  const base = apiBase();
  if (!base) return null;
  let plans: ApiPlan[];
  try {
    const res = await fetch(`${base}/public/plans`, {
      next: { revalidate: PLANS_REVALIDATE_SECONDS, tags: ["plans"] },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    plans = unwrap(await res.json());
  } catch {
    return null;
  }

  const byId = new Map<string, PlanPackage>();
  for (const p of plans) {
    const id = baseCode(p.code);
    const yearly = p.interval?.toUpperCase() === "YEAR";
    const pkg =
      byId.get(id) ??
      ({
        id,
        name: p.name,
        monthly: null,
        annual: null,
        modules: [],
        maxBranches: 1,
        perBranch: false,
      } satisfies PlanPackage);
    const price = { amount: p.priceAmount, currency: p.currency, planCode: p.code };
    if (yearly) pkg.annual = price;
    else {
      pkg.monthly = price;
      pkg.name = p.name;
    }
    // Monthly row wins for the feature set; annual fills in if it's alone.
    if (!yearly || pkg.modules.length === 0) {
      pkg.modules = p.features?.enabledModules ?? pkg.modules;
      pkg.maxBranches = p.features?.maxBranchesPerRestaurant ?? pkg.maxBranches;
    }
    pkg.perBranch = pkg.maxBranches > 1;
    byId.set(id, pkg);
  }

  const rank = (p: PlanPackage) => {
    const i = KNOWN_ORDER.indexOf(p.id);
    return i === -1 ? KNOWN_ORDER.length : i;
  };
  return [...byId.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.monthly?.amount ?? a.annual?.amount ?? 0) - (b.monthly?.amount ?? b.annual?.amount ?? 0),
  );
});

/** Module groups for the comparison table (codes from the API's plan matrix). */
export const MODULE_GROUPS: { key: string; codes: string[] }[] = [
  {
    key: "service",
    codes: ["POS", "ORDERS", "TABLES", "KDS", "MENU", "QR_MENU", "RESERVATIONS", "ROOMS", "CONSUMER_APP", "STAFF", "STAFF_PIN"],
  },
  { key: "payments", codes: ["PAYMENTS", "ONLINE_PAYMENTS", "FISCAL_HDM", "EDGE_HUB"] },
  {
    key: "stock",
    codes: ["RECIPES", "INVENTORY", "FIFO_COST", "PRODUCTION", "EXPENSES", "SALES_IMPORT"],
  },
  {
    key: "reports",
    codes: [
      "SALES_REPORTS",
      "EXCEL_EXPORT_SALES",
      "PRODUCT_SALES_REPORT",
      "INVENTORY_DAILY_REPORT",
      "PROFIT_REPORT",
      "EXCEL_EXPORT_ALL",
      "UNLIMITED_REPORT_HISTORY",
    ],
  },
  { key: "team", codes: ["CUSTOM_ROLES", "AUDIT_LOG", "AI_ASSISTANT"] },
  { key: "chain", codes: ["MULTI_BRANCH", "BRANCH_REPORTS", "BRANCH_TRANSFERS", "BRANCH_SCOPED_ROLES", "IIKO_MIGRATION"] },
];

/** Every module code with a catalog label. */
export const KNOWN_MODULES = new Set(MODULE_GROUPS.flatMap((g) => g.codes));
