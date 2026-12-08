import type { Locale } from '@/i18n';

type I18n = { hy?: string | null; ru?: string | null; en?: string | null } | null | undefined;

/** Pick the hy/ru/en translation of a catalog name, falling back to the base name. */
export function localName(obj: { name: string; nameI18n?: I18n }, locale: Locale): string {
  const v = obj.nameI18n?.[locale];
  return v && v.trim() ? v : obj.name;
}
