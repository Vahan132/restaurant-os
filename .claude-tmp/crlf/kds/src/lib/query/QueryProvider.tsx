'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { initMonitor } from '@/lib/monitor';
import { API_BASE_URL } from '@/lib/env';

// MONITOR-1: report crashes / failed API calls (with the user's last steps)
// to Platform Admin → Monitoring. Listeners attach in the browser only.
initMonitor({
  source: 'kds',
  apiBase: API_BASE_URL,
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
});

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Kitchens have flaky wifi: don't hammer, but keep data fresh-ish.
            staleTime: 10_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
