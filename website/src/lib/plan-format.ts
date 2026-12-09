/** Client-safe helpers for showing live plan prices. */

function fractionDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** Stored minor units → major units, with the same Intl rule the API/admin use. */
export function toMajor(amountMinor: number, currency: string): number {
  return amountMinor / Math.pow(10, fractionDigits(currency));
}

const SYMBOLS: Record<string, { s: string; before: boolean }> = {
  AMD: { s: "֏", before: false },
  USD: { s: "$", before: true },
  EUR: { s: "€", before: false },
  RUB: { s: "₽", before: false },
};

/**
 * "19 900 ֏" — formatted by hand rather than Intl currency, because Node (server)
 * and browsers ship different ICU data for hy/AMD ("19 900 ֏" vs "֏19,900"),
 * which breaks hydration. Whole amounts drop the decimals.
 */
export function formatPlanPrice(amountMinor: number, currency: string, locale: string): string {
  const major = toMajor(amountMinor, currency);
  const decimals = Number.isInteger(major) ? 0 : fractionDigits(currency);
  const [int, frac] = major.toFixed(decimals).split(".");
  const sep = locale === "en" ? "," : " ";
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const num = frac ? `${grouped}${locale === "en" ? "." : ","}${frac}` : grouped;
  const sym = SYMBOLS[currency];
  if (!sym) return `${num} ${currency}`;
  return sym.before ? `${sym.s}${num}` : `${num} ${sym.s}`;
}

/** Whole-percent saving of the annual price against 12 monthly payments (0 when none). */
export function annualSavingPercent(monthly: number, annual: number): number {
  if (monthly <= 0 || annual <= 0) return 0;
  const pct = Math.round((1 - annual / (monthly * 12)) * 100);
  return pct > 0 ? pct : 0;
}
