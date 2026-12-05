import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { QueryProvider } from '@/lib/query/QueryProvider';
import { ToastProvider } from '@/components/Toast';
import { DeviceHydrator } from '@/components/DeviceHydrator';
import './globals.css';

export const metadata: Metadata = {
  title: 'ArtRestOS Kitchen',
  description: 'RES Kitchen Display System',
};

// Landscape-first kiosk; lock zoom for a stable fullscreen screen.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <QueryProvider>
            <ToastProvider>
              <DeviceHydrator />
              {children}
            </ToastProvider>
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
