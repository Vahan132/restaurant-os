import { getRequestConfig } from 'next-intl/server';
import { applyMessageOverrides, getContentOverrides } from '@/lib/content-overrides';
import { cookies } from 'next/headers';
import { defaultLocale, isLocale, LOCALE_COOKIE } from './locales';

/**
 * Resolves the active locale from a cookie (no URL prefix routing). Default: en.
 * The language switcher writes the cookie and refreshes, re-running this on the server.
 */
export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : defaultLocale;

  return {
    locale,
    // CONTENT-2: Platform Admin edits (Content) over the bundled text.
    messages: applyMessageOverrides(
      (await import(`../../messages/${locale}.json`)).default,
      await getContentOverrides(locale),
    ),
  };
});
