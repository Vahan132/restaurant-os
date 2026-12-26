import en from "../../../messages/en.json";
import hy from "../../../messages/hy.json";
import ru from "../../../messages/ru.json";
import { defaultLocale, locales, type Locale } from "@/config/i18n";
import { docsSlugs } from "@/config/nav";
import { readDocSource } from "@/lib/content/docs-source";
import { DOCS_ARTICLES_PREFIX } from "@/lib/content/overrides";

/**
 * CONTENT-1 — the website's complete bundled text, for Platform Admin →
 * Content → Website. The API pulls this on "Sync from app"; edits are stored
 * as overrides and merged back at runtime (src/lib/content/overrides.ts).
 *
 * Covers every next-intl message (all page titles, paragraphs, buttons, legal
 * text, SEO metadata) and every docs article (title, description, MDX body).
 * Everything here is already public on the site. The path contains a dot so
 * the locale middleware leaves it alone.
 */
export const dynamic = "force-static";

type Format = "text" | "icu" | "markdown";
interface Entry {
  key: string;
  format: Format;
  values: Record<string, string>;
}

const MESSAGES: Record<Locale, unknown> = { en, hy, ru };

function flatten(node: unknown, prefix: string, out: Map<string, string>): void {
  if (typeof node === "string") {
    out.set(prefix, node);
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((v, i) => flatten(v, `${prefix}.${i}`, out));
    return;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  }
}

export async function GET() {
  const entries: Entry[] = [];

  // 1) next-intl messages — the source locale decides which keys exist.
  const flat = Object.fromEntries(
    locales.map((l) => {
      const m = new Map<string, string>();
      flatten(MESSAGES[l], "", m);
      return [l, m];
    }),
  ) as Record<Locale, Map<string, string>>;
  for (const [key, source] of flat[defaultLocale]) {
    const values: Record<string, string> = {};
    for (const l of locales) values[l] = flat[l].get(key) ?? "";
    entries.push({ key, format: /[{}]/.test(source) ? "icu" : "text", values });
  }

  // 2) docs articles (MDX) — title, description and body per locale.
  for (const slug of docsSlugs) {
    const perLocale = await Promise.all(locales.map((l) => readDocSource(l, slug)));
    if (!perLocale[locales.indexOf(defaultLocale)]) continue;
    const pick = (field: "title" | "description" | "body") =>
      Object.fromEntries(locales.map((l, i) => [l, perLocale[i]?.[field] ?? ""]));
    entries.push({
      key: `${DOCS_ARTICLES_PREFIX}${slug}.title`,
      format: "text",
      values: pick("title"),
    });
    entries.push({
      key: `${DOCS_ARTICLES_PREFIX}${slug}.description`,
      format: "text",
      values: pick("description"),
    });
    entries.push({
      key: `${DOCS_ARTICLES_PREFIX}${slug}.body`,
      format: "markdown",
      values: pick("body"),
    });
  }

  return Response.json({ surface: "website", defaultLocale, locales, entries });
}
