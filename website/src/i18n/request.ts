import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import { defaultLocale, type Locale } from "@/config/i18n";
import { applyMessageOverrides, getContentOverrides } from "@/lib/content/overrides";

type Messages = Record<string, unknown>;

async function loadMessages(locale: Locale): Promise<Messages> {
  return (await import(`../../messages/${locale}.json`)).default as Messages;
}

/** Bundled catalog of a locale with its Platform Admin edits (CONTENT-1) applied. */
async function loadEditedMessages(locale: Locale): Promise<Messages> {
  const [bundled, overrides] = await Promise.all([
    loadMessages(locale),
    getContentOverrides(locale),
  ]);
  return applyMessageOverrides(bundled, overrides);
}

/** Recursively overlay `override` onto `base` (override wins on leaves). */
function deepMerge(base: Messages, override: Messages): Messages {
  const out: Messages = { ...base };
  for (const [key, value] of Object.entries(override)) {
    const existing = out[key];
    if (
      existing &&
      typeof existing === "object" &&
      !Array.isArray(existing) &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      out[key] = deepMerge(existing as Messages, value as Messages);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Per-request i18n config. English is loaded as the base for every locale and
 * the requested locale is overlaid on top, so any key missing from hy/ru falls
 * back to the English string — a raw message key is never shown. Each locale's
 * Platform Admin edits (Content → Website) are applied on top of its bundle.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale: Locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const base = await loadEditedMessages(defaultLocale);
  const messages =
    locale === defaultLocale ? base : deepMerge(base, await loadEditedMessages(locale));

  return {
    locale,
    messages,
    // Fixed zone keeps server/client date formatting consistent (no hydration
    // mismatch); the business is based in Yerevan.
    timeZone: "Asia/Yerevan",
    formats: {
      dateTime: {
        short: { day: "numeric", month: "short", year: "numeric" },
        long: { day: "numeric", month: "long", year: "numeric" },
      },
    },
  };
});
