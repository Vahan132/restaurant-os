/**
 * CONTENT-1/2 — the apps whose text Platform Admin can edit and translate.
 *
 *  - Web apps ("http") serve their bundled text list at `path` on their own
 *    server; the API pulls it on "Sync from app".
 *  - Mobile apps ("file") can't be asked at runtime, so their text list is a
 *    snapshot in src/modules/platform/content-catalogs/, refreshed with
 *    `npm run content:catalogs` (api) whenever the mobile strings change.
 *
 * Every app merges GET /site-content/:surface/:locale over its bundled strings.
 */
export type ContentSource =
  | {
      kind: 'http';
      /** Path of the catalog JSON on the app's server (incl. its basePath). */
      path: string;
      /** Env var that overrides where the API reaches the app. */
      env:
        | 'WEBSITE_INTERNAL_URL'
        | 'ADMIN_INTERNAL_URL'
        | 'POS_INTERNAL_URL'
        | 'KDS_INTERNAL_URL'
        | 'QRMENU_INTERNAL_URL';
      /** docker-compose service URL (default on the server). */
      dockerUrl: string;
      /** Local dev port (used when PLATFORM_ROOT_DOMAIN is localhost). */
      devPort: number;
    }
  | { kind: 'file'; file: string };

export interface ContentSurfaceDef {
  id: string;
  name: string;
  description: string;
  kind: 'website' | 'web-app' | 'mobile-app';
  source: ContentSource;
}

export const CONTENT_SURFACES: ContentSurfaceDef[] = [
  {
    id: 'website',
    name: 'Website',
    kind: 'website',
    description:
      'Public marketing site, pricing, legal pages, sign-up/account and docs (artrestos.am).',
    source: {
      kind: 'http',
      path: '/content-catalog.json',
      env: 'WEBSITE_INTERNAL_URL',
      dockerUrl: 'http://website:4000',
      devPort: 4000,
    },
  },
  {
    id: 'admin',
    name: 'Restaurant admin',
    kind: 'web-app',
    description: 'Back office for restaurant owners and managers (/admin).',
    source: {
      kind: 'http',
      path: '/admin/content-catalog.json',
      env: 'ADMIN_INTERNAL_URL',
      dockerUrl: 'http://admin:4001',
      devPort: 4001,
    },
  },
  {
    id: 'pos',
    name: 'POS',
    kind: 'web-app',
    description: 'Point of sale for waiters and cashiers (/pos).',
    source: {
      kind: 'http',
      path: '/pos/content-catalog.json',
      env: 'POS_INTERNAL_URL',
      dockerUrl: 'http://pos:4002',
      devPort: 4002,
    },
  },
  {
    id: 'kds',
    name: 'Kitchen display',
    kind: 'web-app',
    description: 'Kitchen screens with tickets and stations (/kitchen).',
    source: {
      kind: 'http',
      path: '/kitchen/content-catalog.json',
      env: 'KDS_INTERNAL_URL',
      dockerUrl: 'http://kds:4003',
      devPort: 4003,
    },
  },
  {
    id: 'qr-menu',
    name: 'QR menu',
    kind: 'web-app',
    description: "Guests' menu, ordering and payment at the table (/qr-menu).",
    source: {
      kind: 'http',
      path: '/qr-menu/content-catalog.json',
      env: 'QRMENU_INTERNAL_URL',
      dockerUrl: 'http://customer:4004',
      devPort: 4004,
    },
  },
  {
    id: 'staff-app',
    name: 'Staff mobile app',
    kind: 'mobile-app',
    description: 'Phone app for waiters, kitchen and managers. Edits load when the app starts.',
    source: { kind: 'file', file: 'staff-app.json' },
  },
  {
    id: 'customer-app',
    name: 'Customer mobile app',
    kind: 'mobile-app',
    description: 'Guest app for finding restaurants and booking. Edits load when the app starts.',
    source: { kind: 'file', file: 'customer-app.json' },
  },
];

export function findSurface(id: string): ContentSurfaceDef | undefined {
  return CONTENT_SURFACES.find((s) => s.id === id);
}

/** i18next = `{{name}}` placeholders (customer mobile app). */
export type CatalogFormat = 'text' | 'icu' | 'markdown' | 'i18next';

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
    const format: CatalogFormat =
      e.format === 'markdown' || e.format === 'icu' || e.format === 'i18next' ? e.format : 'text';
    const values: Record<string, string> = {};
    for (const l of c.locales) {
      const v = e.values?.[l];
      if (typeof v === 'string' && v.length <= 200_000) values[l] = v;
    }
    entries.push({ key: e.key, format, values });
  }
  return { defaultLocale: c.defaultLocale, locales: c.locales, entries };
}
