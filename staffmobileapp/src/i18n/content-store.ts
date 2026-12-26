import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { asyncJSONStorage } from '@/stores/storage';
import { DEFAULT_API_BASE_URL } from '@/config';

/**
 * CONTENT-2 — text edited in Platform Admin → Content → Staff mobile app.
 *
 * Downloaded from the CLOUD API (GET /site-content/staff-app/:locale) when the
 * app starts and kept on the device, so the edits also show while working
 * against a Local hub or offline. translate() checks these before the bundled
 * catalog.
 */
export const CONTENT_SURFACE = 'staff-app';
const LANGS = ['hy', 'en', 'ru'] as const;
const TIMEOUT_MS = 5000;

type Values = Record<string, string>;

interface ContentState {
  overrides: Partial<Record<(typeof LANGS)[number], Values>>;
  /** Bumped when overrides change so translated screens re-render. */
  version: number;
  setAll: (o: ContentState['overrides']) => void;
}

export const useContentStore = create<ContentState>()(
  persist(
    (set) => ({
      overrides: {},
      version: 0,
      setAll: (overrides) => set((s) => ({ overrides, version: s.version + 1 })),
    }),
    {
      name: 'staff-content',
      storage: asyncJSONStorage,
      partialize: (s) => ({ overrides: s.overrides }),
    },
  ),
);

export function contentOverride(locale: string, key: string): string | undefined {
  return useContentStore.getState().overrides[locale as (typeof LANGS)[number]]?.[key];
}

async function fetchValues(base: string, locale: string): Promise<Values | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/site-content/${CONTENT_SURFACE}/${locale}`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { values?: Record<string, unknown> };
    const out: Values = {};
    for (const [k, v] of Object.entries(body.values ?? {})) if (typeof v === 'string') out[k] = v;
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Refresh edits from the cloud API. Keeps the saved ones if it can't be reached. Never throws. */
export async function loadContentOverrides(): Promise<void> {
  const base = DEFAULT_API_BASE_URL;
  if (!base) return;
  const results = await Promise.all(LANGS.map((l) => fetchValues(base, l)));
  if (results.some((r) => r === null)) return; // offline / hub-only: keep what we have
  const next: ContentState['overrides'] = {};
  LANGS.forEach((l, i) => {
    next[l] = results[i] ?? {};
  });
  const prev = useContentStore.getState().overrides;
  if (JSON.stringify(prev) !== JSON.stringify(next)) useContentStore.getState().setAll(next);
}
