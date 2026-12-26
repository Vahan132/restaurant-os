/**
 * Money helpers — REUSED by P3–P5 (cart, discounts, payments, receipts).
 *
 * Amounts move around the system as integer MINOR units, at the currency's ISO
 * grain — the same rule the API, the admin and the fiscal module use (AMD, USD
 * and EUR are 1/100; JPY has no minor unit). So 1,500 AMD is 150000 everywhere.
 *
 * How many decimals are SHOWN is a separate, per-restaurant choice (admin →
 * Settings → "Show price decimals", off by default): off shows whole amounts
 * (1,500), on shows the full grain (1,500.00).
 */

const digitsCache = new Map<string, number>();

/** Number of minor-unit decimals for a currency per ISO 4217 (default 2). */
export function currencyDecimals(currency: string): number {
  const code = currency.toUpperCase();
  const hit = digitsCache.get(code);
  if (hit !== undefined) return hit;
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    // Unknown ISO code — keep the 2-decimal default.
  }
  digitsCache.set(code, digits);
  return digits;
}

/** Convert a human-entered major amount (e.g. 12.50) into integer minor units. */
export function toMinor(major: number, currency: string): number {
  const factor = 10 ** currencyDecimals(currency);
  return Math.round(major * factor);
}

/** Convert integer minor units back into a major decimal amount. */
export function fromMinor(minor: number, currency: string): number {
  const factor = 10 ** currencyDecimals(currency);
  return minor / factor;
}

/**
 * Format an amount given in MINOR units as a localized currency string.
 * e.g. formatMoney(150000, 'AMD')             -> "AMD 1,500"
 *      formatMoney(150000, 'AMD', 'en', true) -> "AMD 1,500.00"
 */
export function formatMoney(
  minor: number,
  currency: string,
  locale = 'en',
  showDecimals = false,
): string {
  const decimals = showDecimals ? currencyDecimals(currency) : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(fromMinor(minor, currency));
  } catch {
    // Unknown ISO code — fall back to a plain number + code suffix.
    return `${fromMinor(minor, currency).toFixed(decimals)} ${currency.toUpperCase()}`;
  }
}
