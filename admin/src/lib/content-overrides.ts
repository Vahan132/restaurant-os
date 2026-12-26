import { cache } from 'react';

/**
 * CONTENT-2 — text edited in Platform Admin → Content → Restaurant admin is stored by
 * the API as per-key overrides and merged here over the bundled messages.
 *
 * Server-only. Reads `${API_INTERNAL_URL}/site-content/admin/:locale`, cached
 * by Next for 60 s, so an edit shows up within about a minute. Any failure (API
 * down, a Local hub without the cloud endpoint, `next build`) returns no
 * overrides — the app then simply uses its bundled text.
 */

export const CONTENT_SURFACE = 'admin';

type Overrides = Record<string, string>;

function apiBase(): string | null {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (internal) return internal.replace(/\/+$/, '');
  const pub = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (pub && /^https?:\/\//.test(pub)) return pub.replace(/\/+$/, '');
  return null;
}

export const getContentOverrides = cache(async (locale: string): Promise<Overrides> => {
  const base = apiBase();
  if (!base) return {};
  try {
    const res = await fetch(
      `${base}/site-content/${CONTENT_SURFACE}/${encodeURIComponent(locale)}`,
      {
        next: { revalidate: 60, tags: ['site-content'] },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!res.ok) return {};
    const body = (await res.json()) as { values?: unknown };
    const values = body?.values;
    if (!values || typeof values !== 'object') return {};
    const out: Overrides = {};
    for (const [k, v] of Object.entries(values as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
});

type Tree = Record<string, unknown> | unknown[];

/**
 * Copy of `messages` with each flat dot-path override applied
 * ("orders.title", "list.items.0"). Only paths that already exist as text in
 * the bundled messages are written, so a stale key can never add junk.
 */
export function applyMessageOverrides<T extends Record<string, unknown>>(
  messages: T,
  overrides: Overrides,
): T {
  const keys = Object.keys(overrides);
  if (!keys.length) return messages;
  const root = structuredClone(messages) as Tree;
  for (const key of keys) {
    const parts = key.split('.');
    let node: Tree | undefined = root;
    for (let i = 0; i < parts.length - 1 && node; i++) {
      const next: unknown = (node as Record<string, unknown>)[parts[i] as string];
      node = next && typeof next === 'object' ? (next as Tree) : undefined;
    }
    const leaf = parts[parts.length - 1] as string;
    if (node && typeof (node as Record<string, unknown>)[leaf] === 'string') {
      (node as Record<string, unknown>)[leaf] = overrides[key];
    }
  }
  return root as T;
}
