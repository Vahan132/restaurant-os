import { getRequestConfig } from 'next-intl/server';
import { applyMessageOverrides, getContentOverrides } from '@/lib/content-overrides';
import { getUserLocale } from './locale';

// Cookie-based locale (no URL prefix) — simpler routing for a single-screen kiosk.
export default getRequestConfig(async () => {
  const locale = await getUserLocale();
  return {
    locale,
    // CONTENT-2: Platform Admin edits (Content) over the bundled text.
    messages: applyMessageOverrides(
      (await import(`./messages/${locale}.json`)).default,
      await getContentOverrides(locale),
    ),
  };
});
