import { cache } from "react";

/**
 * CONTENT-1 — text edited in Platform Admin (Content → Website) is stored by the
 * API as per-key overrides and merged here over the bundled messages/docs.
 *
 * Server-only. Reads `${API_INTERNAL_URL}/site-content/website/:locale`, cached
 * by Next for 60 s, so an edit shows up on the live site within about a minute.
 * Any failure (API down, during `next build`) returns no overrides — the site
 * then simply renders its bundled text.
 */

export const CONTENT_SURFACE = "website";
/** Keys under this prefix are docs articles, not next-intl messages. */
export const DOCS_ARTICLES_PREFIX = "docsArticles.";
export const CONTENT_REVALIDATE_SECONDS = 60;

type Overrides = Record<string, string>;

function apiBase(): string | null {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (internal) return internal.replace(/\/+$/, "");
  const pub = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (pub && /^https?:\/\//.test(pub)) return pub.replace(/\/+$/, "");
  return null;
}

export const getContentOverrides = cache(async (locale: string): Promise<Overrides> => {
  const base = apiBase();
  if (!base) return {};
  try {
    const res = await fetch(
      `${base}/site-content/${CONTENT_SURFACE}/${encodeURIComponent(locale)}`,
      {
        next: { revalidate: CONTENT_REVALIDATE_SECONDS, tags: ["site-content"] },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!res.ok) return {};
    const body = (await res.json()) as { values?: unknown };
    const values = body?.values;
    if (!values || typeof values !== "object") return {};
    const out: Overrides = {};
    for (const [k, v] of Object.entries(values as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
});

type Tree = Record<string, unknown> | unknown[];

/**
 * Returns a copy of `messages` with each flat dot-path override applied
 * ("home.hero.title", "home.pillars.pos.points.0"). Only paths that already
 * exist in the bundled messages are written, so a stale or mistyped key can
 * never add junk to the tree. Docs-article keys are skipped.
 */
export function applyMessageOverrides<T extends Record<string, unknown>>(
  messages: T,
  overrides: Overrides,
): T {
  const keys = Object.keys(overrides).filter((k) => !k.startsWith(DOCS_ARTICLES_PREFIX));
  if (!keys.length) return messages;
  const root = structuredClone(messages) as Tree;
  for (const key of keys) {
    const parts = key.split(".");
    let node: Tree | undefined = root;
    for (let i = 0; i < parts.length - 1 && node; i++) {
      const next: unknown = (node as Record<string, unknown>)[parts[i]];
      node = next && typeof next === "object" ? (next as Tree) : undefined;
    }
    const leaf = parts[parts.length - 1];
    if (node && typeof (node as Record<string, unknown>)[leaf] === "string") {
      (node as Record<string, unknown>)[leaf] = overrides[key];
    }
  }
  return root as T;
}

export interface DocOverride {
  title?: string;
  description?: string;
  body?: string;
}

export async function getDocOverride(locale: string, slug: string): Promise<DocOverride> {
  const o = await getContentOverrides(locale);
  const p = `${DOCS_ARTICLES_PREFIX}${slug}.`;
  return { title: o[`${p}title`], description: o[`${p}description`], body: o[`${p}body`] };
}
