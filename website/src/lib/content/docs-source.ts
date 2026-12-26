import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * CONTENT-1 — reads a docs article's MDX source from disk and splits it into
 * the editable parts: title + description (from `export const metadata`) and
 * the body (everything after it). Server-only (node:fs).
 */

const DOCS_DIR = path.join(process.cwd(), "src", "content", "docs");
const METADATA_RE = /^export const metadata = \{[\s\S]*?\n\};?[ \t]*\r?\n/m;

function readString(block: string, field: string): string {
  const m = new RegExp(`${field}:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(block);
  if (!m) return "";
  try {
    return JSON.parse(`"${m[1]}"`) as string;
  } catch {
    return m[1];
  }
}

export interface DocSource {
  title: string;
  description: string;
  body: string;
}

export async function readDocSource(locale: string, slug: string): Promise<DocSource | null> {
  if (!/^[a-z]{2,3}$/.test(locale) || !/^[a-z0-9-]+$/.test(slug)) return null;
  let raw: string;
  try {
    raw = await fs.readFile(path.join(DOCS_DIR, locale, `${slug}.mdx`), "utf8");
  } catch {
    return null;
  }
  const meta = METADATA_RE.exec(raw);
  const block = meta?.[0] ?? "";
  const body = (
    meta ? raw.slice(0, meta.index) + raw.slice(meta.index + block.length) : raw
  ).replace(/^\s+/, "");
  return { title: readString(block, "title"), description: readString(block, "description"), body };
}
