'use client';

import type { ReactNode } from 'react';

import { BranchSync } from '@/components/shell/branch-sync';
import { EdgeBanner } from '@/components/shell/edge-banner';
import { FeatureRouteGate } from '@/components/shell/feature-gate';
import { Sidebar } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-[100dvh] overflow-hidden bg-gray-50">
      <BranchSync />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <EdgeBanner />
        <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6">
          <FeatureRouteGate>{children}</FeatureRouteGate>
        </main>
      </div>
    </div>
  );
}
