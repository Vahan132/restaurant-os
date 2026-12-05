/**
 * CONTENT-1 — the apps whose text Platform Admin can edit and translate. Each
 * surface serves its own bundled content list at `catalogPath`; the API pulls it
 * on "Sync" and stores per-key overrides the surface reads back at runtime.
 *
 * To add a web or mobile app later: expose the same catalog JSON from the app
 * (or a build artifact), add an entry here, and have the app merge
 * GET /site-content/:surface/:locale over its bundled strings.
 */
export interface ContentSurfaceDef {
  id: string;
  name: string;
  description: string;
  /** Path of the catalog JSON on the surface's own server. */
  catalogPath: string;
}

export const CONTENT_SURFACES: ContentSurfaceDef[] = [
  {
    id: 'website',
    name: 'Website',
    description:
      'Public marketing site, pricing, legal pages, sign-up/account and docs (artrestos.am).',
    catalogPath: '/content-catalog.json',
  },
];

export function findSurface(id: string): ContentSurfaceDef | undefined {
  return CONTENT_SURFACES.find((s) => s.id === id);
}

export type CatalogFormat = 'text' | 'icu' | 'markdown';

export interface CatalogEntry {
  key: string;
  format: CatalogFormat;
  values: Record<string, string>;
}

export interface ContentCatalog {
  defaultLocale: string;
  locales: string[];
  entries: CatalogEntry[];
}

const LOCALE_RE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const KEY_RE = /^[A-Za-z0-9_\-.:/]{1,300}$/;

/** Validates a catalog received from a surface; throws a readable Error. */
export function parseCatalog(raw: unknown): ContentCatalog {
  const c = raw as Partial<ContentCatalog> | null;
  if (!c || typeof c !== 'object') throw new Error('The catalog is not a JSON object.');
  if (
    !Array.isArray(c.locales) ||
    !c.locales.length ||
    !c.locales.every((l) => LOCALE_RE.test(l))
  ) {
    throw new Error('The catalog has no valid "locales".');
  }
  if (typeof c.defaultLocale !== 'string' || !c.locales.includes(c.defaultLocale)) {
    throw new Error('The catalog "defaultLocale" is not one of its locales.');
  }
  if (!Array.isArray(c.entries) || c.entries.length > 20_000) {
    throw new Error('The catalog "entries" list is missing or too large.');
  }
  const seen = new Set<string>();
  const entries: CatalogEntry[] = [];
  for (const e of c.entries) {
    if (!e || typeof e.key !== 'string' || !KEY_RE.test(e.key) || seen.has(e.key)) {
      throw new Error(`Invalid or duplicate catalog key: ${String(e?.key)}`);
    }
    seen.add(e.key);
    const format: CatalogFormat = e.format === 'markdown' || e.format === 'icu' ? e.format : 'text';
    const values: Record<string, string> = {};
    for (const l of c.locales) {
      const v = e.values?.[l];
      if (typeof v === 'string' && v.length <= 200_000) values[l] = v;
    }
    entries.push({ key: e.key, format, values });
  }
  return { defaultLocale: c.defaultLocale, locales: c.locales, entries };
}
