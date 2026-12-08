"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui/toast";
import { initMonitor } from "@/lib/monitor";
import { API_BASE_URL } from "@/lib/api-client";

// MONITOR-1: report crashes / failed API calls (with the user's last steps)
// to Platform Admin → Monitoring. Listeners attach in the browser only.
initMonitor({
  source: "platform-admin",
  apiBase: API_BASE_URL,
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
});

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
