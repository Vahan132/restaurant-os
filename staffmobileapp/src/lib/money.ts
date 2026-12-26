/**
 * Money helpers — REUSED by P3–P5 (cart, discounts, payments, receipts).
 *
 * Amounts move around the system as integer MINOR units at the currency's ISO
 * grain — the same rule the API, the admin and the POS use (AMD, USD and EUR
 * are 1/100; JPY has no minor unit). So 1,500 AMD is 150000 everywhere.
 *
 * How many decimals are SHOWN is a per-restaurant setting (admin → Settings →
 * "Show price decimals", off by default): off shows whole amounts.
 */

/** Currencies that have no minor unit (amount in minor === amount in major). */
const ZERO_DECIMAL_CURRENCIES = new Set([
  'JPY',
  'KRW',
  'VND',
  'CLP',
  'ISK',
  'UGX',
  'XAF',
  'XOF',
  'PYG',
  'RWF',
]);

const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'KWD', 'OMR', 'TND', 'JOD']);

/** Number of minor-unit decimals for a currency (default 2). */
export function currencyDecimals(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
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
