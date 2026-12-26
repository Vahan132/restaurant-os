/**
 * Money handling. API prices are INTEGER MINOR UNITS in the restaurant
 * currency (e.g. AMD has 0 fraction digits -> minor == major; USD/RUB have 2).
 * Inputs are parsed to minor units before sending; displays are formatted from
 * minor units. Never send floats in request payloads.
 *
 * PRICE-1: how many decimals are SHOWN is a restaurant setting (Settings →
 * "Show price decimals", off by default): off shows whole amounts (1,500), on
 * shows the full grain (1,500.00). POS and the other apps follow the same
 * rule, so a price reads the same everywhere. Storage is not affected.
 */

let showPriceDecimals = false;

/** Set once from the restaurant settings (see PriceDisplaySync in the shell). */
export function setShowPriceDecimals(value: boolean): void {
  showPriceDecimals = value;
}

export function getShowPriceDecimals(): boolean {
  return showPriceDecimals;
}

/** Fraction digits for a currency per Intl (AMD -> 0, USD/RUB -> 2). */
export function currencyFractionDigits(currency: string): number {
  try {
    const opts = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).resolvedOptions();
    return opts.maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** Format integer minor units as a localized currency string (PRICE-1 decimals). */
export function formatMoney(minor: number, currency: string): string {
  const digits = currencyFractionDigits(currency);
  const major = minor / 10 ** digits;
  const shown = showPriceDecimals ? digits : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: shown,
      maximumFractionDigits: shown,
    }).format(major);
  } catch {
    return `${major.toFixed(shown)} ${currency}`;
  }
}

/**
 * Always the full grain, whatever the setting — for per-unit COSTS (cost per
 * gram, per piece…), where the fraction is the information.
 */
export function formatMoneyPrecise(minor: number, currency: string): string {
  const digits = currencyFractionDigits(currency);
  const major = minor / 10 ** digits;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${major.toFixed(digits)} ${currency}`;
  }
}

/**
 * Parse a user-entered amount (major units) into integer minor units.
 * Returns null for invalid or negative input.
 */
export function toMinor(input: string | number, currency: string): number | null {
  const digits = currencyFractionDigits(currency);
  const raw =
    typeof input === 'number' ? input : parseFloat(String(input).trim().replace(',', '.'));
  if (!Number.isFinite(raw) || raw < 0) return null;
  return Math.round(raw * 10 ** digits);
}

/** Convert integer minor units back to a major-unit number for input fields. */
export function fromMinor(minor: number, currency: string): number {
  const digits = currencyFractionDigits(currency);
  return minor / 10 ** digits;
}

/**
 * Editable string for a money input. With price decimals off a whole amount is
 * shown whole ("1500"); an amount that does carry a fraction keeps it, so
 * opening and saving a form never changes the stored value.
 */
export function minorToInput(minor: number, currency: string): string {
  const digits = currencyFractionDigits(currency);
  const factor = 10 ** digits;
  const whole = minor % factor === 0;
  return (minor / factor).toFixed(!showPriceDecimals && whole ? 0 : digits);
}

/** HOME-2: short money for chart axes and labels (e.g. "AMD 230K"). */
export function formatMoneyCompact(minor: number, currency: string): string {
  const major = minor / 10 ** currencyFractionDigits(currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(major);
  } catch {
    return `${Math.round(major)} ${currency}`;
  }
}
