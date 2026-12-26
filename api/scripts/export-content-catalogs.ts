/**
 * CONTENT-2 — snapshot the mobile apps' bundled text for Platform Admin → Content.
 *
 * The web apps serve their own text list at runtime; the mobile apps can't, so
 * this script reads their locale files from the monorepo and writes
 * src/modules/platform/content-catalogs/{staff-app,customer-app}.json (shipped
 * in the API image). Run it whenever mobile strings change, then press
 * "Sync from app" for that app in Platform Admin → Content:
 *
 *   npm run content:catalogs
 */
import * as fs from 'fs';
import * as path from 'path';

type Tree = Record<string, unknown>;
type Format = 'text' | 'icu' | 'i18next';
interface Entry {
  key: string;
  format: Format;
  values: Record<string, string>;
}

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(__dirname, '..', 'src', 'modules', 'platform', 'content-catalogs');
const LOCALES = ['en', 'hy', 'ru'] as const;

function flatten(node: unknown, prefix: string, out: Map<string, string>): void {
  if (typeof node === 'string') out.set(prefix, node);
  else if (Array.isArray(node)) node.forEach((v, i) => flatten(v, `${prefix}.${i}`, out));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
}

function catalog(trees: Record<(typeof LOCALES)[number], Tree>, formatOf: (s: string) => Format) {
  const flat = Object.fromEntries(
    LOCALES.map((l) => {
      const m = new Map<string, string>();
      flatten(trees[l], '', m);
      return [l, m];
    }),
  ) as Record<(typeof LOCALES)[number], Map<string, string>>;
  const entries: Entry[] = [];
  for (const [key, source] of flat.en) {
    entries.push({
      key,
      format: formatOf(source),
      values: Object.fromEntries(LOCALES.map((l) => [l, flat[l].get(key) ?? ''])),
    });
  }
  return { defaultLocale: 'en', locales: [...LOCALES], entries };
}

function readJson(file: string): Tree {
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')) as Tree;
}

function write(name: string, data: unknown): void {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  const n = (data as { entries: unknown[] }).entries.length;
  console.log(`wrote ${path.relative(ROOT, file)} (${n} texts)`);
}

// Staff app: POS/KDS-style ICU-lite JSON + its own "staff" namespace (see staffmobileapp/src/i18n/index.ts).
const staff = Object.fromEntries(
  LOCALES.map((l) => [
    l,
    {
      ...readJson(`staffmobileapp/src/i18n/messages/${l}.json`),
      staff: readJson(`staffmobileapp/src/i18n/staff/${l}.json`),
    },
  ]),
) as Record<(typeof LOCALES)[number], Tree>;
write(
  'staff-app.json',
  catalog(staff, (s) => (/[{}]/.test(s) ? 'icu' : 'text')),
);

// Customer app: i18next resources ({{var}} placeholders) exported from TS files.
/* eslint-disable @typescript-eslint/no-require-imports */
const customer = Object.fromEntries(
  LOCALES.map((l) => [
    l,
    require(path.join(ROOT, `customermobileapp/src/i18n/locales/${l}.ts`))[l] as Tree,
  ]),
) as Record<(typeof LOCALES)[number], Tree>;
write(
  'customer-app.json',
  catalog(customer, (s) => (/\{\{/.test(s) ? 'i18next' : 'text')),
);
