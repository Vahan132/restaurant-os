import type { ComponentType } from "react";
import { evaluate } from "@mdx-js/mdx";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { useMDXComponents } from "../../../mdx-components";

/**
 * CONTENT-1 — renders a docs article body edited in Platform Admin. Same
 * plugins and component map as the bundled .mdx files.
 *
 * Edited bodies are text, not code: ESM (import/export) and `{…}` JavaScript
 * expressions are rejected before evaluation, so content saved in the database
 * can only use Markdown and the global doc components (Callout, Note, Steps,
 * Step) with plain string attributes. On any problem the caller falls back to
 * the bundled article.
 */

const FORBIDDEN = new Set([
  "mdxjsEsm",
  "mdxFlowExpression",
  "mdxTextExpression",
  "mdxJsxExpressionAttribute",
]);

type MdNode = {
  type: string;
  children?: MdNode[];
  attributes?: Array<{ type: string; value?: unknown }>;
};

function rejectCode() {
  return (tree: MdNode) => {
    const walk = (node: MdNode) => {
      if (FORBIDDEN.has(node.type))
        throw new Error(`Code is not allowed in edited docs (${node.type}).`);
      for (const attr of node.attributes ?? []) {
        if (FORBIDDEN.has(attr.type) || (attr.value && typeof attr.value === "object")) {
          throw new Error("Only plain text attributes are allowed in edited docs.");
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

const cacheByBody = new Map<string, ComponentType>();

export async function compileDocBody(body: string): Promise<ComponentType | null> {
  const hit = cacheByBody.get(body);
  if (hit) return hit;
  try {
    const mod = await evaluate(body, {
      ...runtime,
      remarkPlugins: [rejectCode, remarkGfm],
      rehypePlugins: [rehypeSlug],
      useMDXComponents: () => useMDXComponents({}),
    });
    const Content = mod.default as ComponentType;
    if (cacheByBody.size > 100) cacheByBody.clear();
    cacheByBody.set(body, Content);
    return Content;
  } catch (err) {
    console.error("[content] edited docs article could not be rendered:", (err as Error).message);
    return null;
  }
}
