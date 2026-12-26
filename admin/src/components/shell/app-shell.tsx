'use client';

import { Suspense, type ReactNode } from 'react';

import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { useAssistantStore } from '@/lib/assistant/use-assistant';

import { BranchSync } from '@/components/shell/branch-sync';
import { CommandPalette } from '@/components/shell/command-palette';
import { EdgeBanner } from '@/components/shell/edge-banner';
import { FeatureRouteGate } from '@/components/shell/feature-gate';
import { PriceDisplayBoundary } from '@/components/shell/price-display';
import { SectionNav } from '@/components/shell/section-nav';
import { SectionTabs } from '@/components/shell/section-tabs';
import { Topbar } from '@/components/shell/topbar';

/**
 * NAV-2 shell: top bar, section tabs, then the page — with the section's own
 * grouped side menu beside it (chips above it below `lg`). The tabs and side
 * menu read ?tab= (Settings → Payments / Fiscal), hence the Suspense boundary.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const assistantOpen = useAssistantStore((s) => s.open);
  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-canvas">
      <BranchSync />
      <Topbar />
      <Suspense fallback={<div className="h-12 shrink-0 border-b border-line" />}>
        <SectionTabs />
      </Suspense>
      <EdgeBanner />
      <main
        className={`min-w-0 flex-1 overflow-y-auto transition-[margin] duration-300 ${assistantOpen ? 'xl:mr-[400px]' : ''}`}
      >
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 p-3 sm:p-4 lg:flex-row lg:gap-6 lg:p-6">
          <Suspense fallback={null}>
            <SectionNav />
          </Suspense>
          <div className="min-w-0 flex-1">
            <PriceDisplayBoundary>
              <FeatureRouteGate>{children}</FeatureRouteGate>
            </PriceDisplayBoundary>
          </div>
        </div>
      </main>
      <Suspense fallback={null}>
        <CommandPalette />
      </Suspense>
      <AssistantPanel />
    </div>
  );
}
