'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { FloorPlanView } from '@/components/tables/floor-plan-view';
import { ManageView } from '@/components/tables/manage-view';
import { useVenueWords } from '@/lib/features/venue';

type Tab = 'floorPlan' | 'manage';

export function TablesManager() {
  const t = useTranslations('tables');
  const venue = useVenueWords();
  const [tab, setTab] = useState<Tab>('floorPlan');

  const tabs: { key: Tab; label: string }[] = [
    { key: 'floorPlan', label: t('floorPlan') },
    { key: 'manage', label: t('manage') },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-gray-900 sm:text-2xl">{venue.w('title')}</h1>

      <div className="no-scrollbar flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_0_#e5e7eb]">
        {tabs.map((tabItem) => (
          <button
            key={tabItem.key}
            type="button"
            onClick={() => setTab(tabItem.key)}
            className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === tabItem.key
                ? 'border-brand text-brand'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {tab === 'floorPlan' ? <FloorPlanView /> : <ManageView />}
    </div>
  );
}
