import i18n, { SUPPORTED_LOCALES } from './index';
import { API_BASE_URL } from '@/config';

/**
 * CONTENT-2 — text edited in Platform Admin → Content → Customer mobile app.
 *
 * On launch the app downloads the edited texts for every language from
 * GET {API}/site-content/customer-app/:locale and lays them over the bundled
 * i18next resources. Only keys the app already ships are touched; if the API
 * can't be reached the bundled text is used. Keys look like "common.tabs.home"
 * (namespace first).
 */
export const CONTENT_SURFACE = 'customer-app';
const TIMEOUT_MS = 5000;

async function fetchValues(locale: string): Promise<Record<string, string>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `${API_BASE_URL.replace(/\/+$/, '')}/site-content/${CONTENT_SURFACE}/${locale}`,
      { signal: controller.signal, headers: { accept: 'application/json' } },
    );
    if (!res.ok) return {};
    const body = (await res.json()) as { values?: Record<string, unknown> };
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.values ?? {})) if (typeof v === 'string') out[k] = v;
    return out;
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

/** Download and apply edits for all languages. Safe to call any time; never throws. */
export async function loadContentOverrides(): Promise<void> {
  if (!API_BASE_URL) return;
  let changed = false;
  await Promise.all(
    SUPPORTED_LOCALES.map(async (lng) => {
      const values = await fetchValues(lng);
      for (const [key, value] of Object.entries(values)) {
        const dot = key.indexOf('.');
        if (dot <= 0) continue;
        const ns = key.slice(0, dot);
        const path = key.slice(dot + 1);
        // Only replace texts the app ships — a stale or mistyped key adds nothing.
        if (typeof i18n.getResource(lng, ns, path) !== 'string') continue;
        i18n.addResource(lng, ns, path, value, { silent: true });
        changed = true;
      }
    }),
  );
  // Re-render screens with the new texts.
  if (changed) await i18n.changeLanguage(i18n.language);
}
