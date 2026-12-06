"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { initMonitor } from "@/lib/monitor";
import { API_BASE_URL } from "@/api/http-client";

// MONITOR-1: report crashes / failed API calls (with the user's last steps)
// to Platform Admin → Monitoring. Listeners attach in the browser only.
initMonitor({
  source: "website",
  apiBase: API_BASE_URL,
  appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
});

/**
 * Client providers mounted once at the root: React Query + a warm,
 * design-system-themed toaster.
 */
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
      {children}
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "rgb(var(--color-paper))",
            color: "rgb(var(--color-ink))",
            border: "1px solid rgb(var(--color-line))",
            borderRadius: "14px",
            fontFamily: "var(--font-sans)",
          },
        }}
      />
    </QueryClientProvider>
  );
}
