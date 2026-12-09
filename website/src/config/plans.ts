/**
 * Pricing page config. Plans, prices and modules are LIVE from the API
 * (see src/lib/plans.ts) — only the FAQ order lives here.
 */

/** FAQ entry keys, in display order. Text lives under `plans.faq.<key>`. */
export const faqKeys = ["trial", "change", "hardware", "cut", "portable"] as const;
