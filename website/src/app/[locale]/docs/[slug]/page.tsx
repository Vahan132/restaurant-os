import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { docsSlugs } from "@/config/nav";
import { loadDoc } from "@/content/docs/registry";
import { localizedAlternates } from "@/i18n/metadata";
import { compileDocBody } from "@/lib/content/compile-doc";
import { getDocOverride } from "@/lib/content/overrides";

// CONTENT-1: pick up Platform Admin edits without a redeploy (seconds; must be a
// literal — keep in step with CONTENT_REVALIDATE_SECONDS).
export const revalidate = 60;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => docsSlugs.map((slug) => ({ locale, slug })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const mod = await loadDoc(locale, slug);
  if (!mod) return {};
  const edited = await getDocOverride(locale, slug);
  return {
    title: edited.title || mod.metadata.title,
    description: edited.description || mod.metadata.description,
    alternates: localizedAlternates(locale, `/docs/${slug}`),
  };
}

export default async function DocPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  if (!docsSlugs.includes(slug)) notFound();

  const mod = await loadDoc(locale, slug);
  if (!mod) notFound();

  // An article edited in Platform Admin replaces the bundled one; if it can't be
  // rendered (or there is none) the bundled MDX is used.
  const edited = await getDocOverride(locale, slug);
  const EditedDoc = edited.body ? await compileDocBody(edited.body) : null;
  const Doc = EditedDoc ?? mod.default;
  return <Doc />;
}
