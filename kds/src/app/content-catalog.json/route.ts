import en from '../../i18n/messages/en.json';
import hy from '../../i18n/messages/hy.json';
import ru from '../../i18n/messages/ru.json';

/**
 * CONTENT-2 — this app's complete bundled text, for Platform Admin → Content →
 * Kitchen display. The API pulls it on "Sync from app"; edits are merged back at runtime
 * (src/lib/content-overrides.ts). Everything here already ships to the browser.
 * The dot in the path keeps it clear of page routes and middleware.
 */
export const dynamic = 'force-static';

const LOCALES = ['en', 'hy', 'ru'] as const;
const MESSAGES: Record<(typeof LOCALES)[number], unknown> = { en, hy, ru };

function flatten(node: unknown, prefix: string, out: Map<string, string>): void {
  if (typeof node === 'string') out.set(prefix, node);
  else if (Array.isArray(node)) node.forEach((v, i) => flatten(v, `${prefix}.${i}`, out));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
}

export function GET() {
  const flat = LOCALES.map((l) => {
    const m = new Map<string, string>();
    flatten(MESSAGES[l], '', m);
    return [l, m] as const;
  });
  const en = flat[0]?.[1] ?? new Map<string, string>();
  const entries = [...en].map(([key, source]) => ({
    key,
    format: /[{}]/.test(source) ? 'icu' : 'text',
    values: Object.fromEntries(flat.map(([l, m]) => [l, m.get(key) ?? ''])),
  }));
  return Response.json({ surface: 'kds', defaultLocale: 'en', locales: [...LOCALES], entries });
}
