import type { Metadata } from 'next';
// NAV-2 type, self-hosted from npm so builds (and the offline hub) never need Google:
// Archivo for titles, Inter for text, Noto Sans Armenian for hy, Plex Mono for codes.
import '@fontsource-variable/archivo';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-armenian';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

import { QueryProvider } from '@/components/providers/query-provider';
import { Toaster } from '@/components/ui/toaster';

import './globals.css';

export const metadata: Metadata = {
  title: 'ArtRestOS — Admin',
  description: 'ArtRestOS restaurant admin console',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryProvider>
            {children}
            <Toaster />
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
