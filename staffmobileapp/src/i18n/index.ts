import { useCallback } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getLocales } from 'expo-localization';
import { asyncJSONStorage } from '@/stores/storage';
import en from './messages/en.json';
import hy from './messages/hy.json';
import ru from './messages/ru.json';
import staffEn from './staff/en.json';
import staffHy from './staff/hy.json';
import staffRu from './staff/ru.json';
import { format, type Values } from './format';
import { contentOverride, useContentStore } from './content-store';

export type { Values };

/**
 * Tiny next-intl compatible i18n layer. The POS + KDS web apps' message
 * catalogs are reused verbatim (ICU-lite: `{name}` and
 * `{count, plural, one {...} other {...}}`), so `useTranslations('ns')`
 * behaves like next-intl and the ported hooks work unchanged.
 */
export type Locale = 'hy' | 'en' | 'ru';
export const LOCALES: { code: Locale; label: string }[] = [
  { code: 'hy', label: 'Հայերեն' },
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
];

type Messages = Record<string, unknown>;
const CATALOG: Record<Locale, Messages> = {
  en: { ...(en as Messages), staff: staffEn },
  hy: { ...(hy as Messages), staff: staffHy },
  ru: { ...(ru as Messages), staff: staffRu },
};

function deviceLocale(): Locale {
  try {
    const code = getLocales()[0]?.languageCode;
    if (code === 'hy' || code === 'ru' || code === 'en') return code;
  } catch {
    /* ignore */
  }
  return 'hy';
}

interface LocaleState {
  locale: Locale;
  setLocale: (l: Locale) => void;
}

export const useLocaleStore = create<LocaleState>()(
  persist(
    (set) => ({ locale: deviceLocale(), setLocale: (locale) => set({ locale }) }),
    { name: 'staff-locale', storage: asyncJSONStorage },
  ),
);

function lookup(messages: Messages, path: string): string | undefined {
  let node: unknown = messages;
  for (const part of path.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function translate(locale: Locale, key: string, values?: Values): string {
  const bundled = lookup(CATALOG[locale], key);
  // CONTENT-2: a Platform Admin edit wins, but only for texts the app ships.
  const edited = bundled !== undefined ? contentOverride(locale, key) : undefined;
  const tpl = edited ?? bundled ?? lookup(CATALOG.en, key);
  if (tpl === undefined) return key.split('.').pop() ?? key;
  return format(tpl, values, locale);
}

export type TFn = (key: string, values?: Values) => string;

/** next-intl style: `const t = useTranslations('builder'); t('sentTitle')`. */
export function useTranslations(namespace?: string): TFn {
  const locale = useLocaleStore((s) => s.locale);
  // Re-create t() when Platform Admin edits arrive so screens re-render.
  const contentVersion = useContentStore((s) => s.version);
  return useCallback(
    (key: string, values?: Values) =>
      translate(locale, namespace ? `${namespace}.${key}` : key, values),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, namespace, contentVersion],
  );
}

export function useLocale(): Locale {
  return useLocaleStore((s) => s.locale);
}

/** Non-hook translate for module-level code (toasts from stores etc.). */
export function t(key: string, values?: Values): string {
  return translate(useLocaleStore.getState().locale, key, values);
}
