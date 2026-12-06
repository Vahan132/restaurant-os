'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { isNotFound } from '@/api/mutator';
import { initMonitor } from '@/lib/monitor';

// MONITOR-1: report crashes / failed API calls (with the user's last steps)
// to Platform Admin → Monitoring. Listeners attach in the browser only.
initMonitor({
  source: 'customer',
  apiBase: process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:3001',
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
});

export default function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            // Don't hammer the backend when the restaurant simply doesn't exist.
            retry: (failureCount, error) => !isNotFound(error) && failureCount < 2,
          },
        },
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
