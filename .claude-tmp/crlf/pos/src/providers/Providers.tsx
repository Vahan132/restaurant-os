'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RealtimeProvider } from '@/lib/realtime/RealtimeProvider';
import { HubHealthProvider } from '@/lib/hub/HubHealthProvider';
import { Toaster } from '@/lib/toast';
import { ConnectionBanner } from '@/components/shell/ConnectionBanner';
import { HubBlockingOverlay } from '@/components/shell/HubBlockingOverlay';
import { OrderReadyNotifier } from '@/components/shell/OrderReadyNotifier';
import { PermissionsSync } from '@/components/shell/PermissionsSync';
import { AuthGate } from '@/components/auth/AuthGate';
import { BranchGate } from '@/components/branch/BranchGate';
import { DeviceEnrollmentGate } from '@/components/device/DeviceEnrollmentGate';
import { initMonitor } from '@/lib/monitor';
import { API_BASE_URL } from '@/api/mutator';

// MONITOR-1: report crashes / failed API calls (with the user's last steps)
// to Platform Admin → Monitoring. Listeners attach in the browser only.
initMonitor({
  source: 'pos',
  apiBase: API_BASE_URL,
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
});

/**
 * Client-side provider stack: React Query + realtime socket + global
 * notification surfaces (connection banner, order-ready toasts) + auth routing.
 */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30 * 1000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <HubHealthProvider>
        <RealtimeProvider>
          <DeviceEnrollmentGate>
            <AuthGate>
              <BranchGate>{children}</BranchGate>
            </AuthGate>
          </DeviceEnrollmentGate>
          <ConnectionBanner />
          <HubBlockingOverlay />
          <OrderReadyNotifier />
          <PermissionsSync />
          <Toaster />
        </RealtimeProvider>
      </HubHealthProvider>
    </QueryClientProvider>
  );
}
