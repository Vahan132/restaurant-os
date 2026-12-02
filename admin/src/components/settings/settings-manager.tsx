'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { OperationsTab } from '@/components/settings/operations-tab';
import { PaymentsTab } from '@/components/settings/payments-tab';
import { FiscalTab } from '@/components/settings/fiscal-tab';
import { ProfileTab } from '@/components/settings/profile-tab';
import { BusinessTypeCard } from '@/components/settings/business-type-card';
import { SecurityTab } from '@/components/settings/security-tab';
import { Can } from '@/components/auth/can';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useFeatures } from '@/lib/features/use-features';
import { PERMISSIONS } from '@/lib/permissions';

// Branch management moved to its own screen (/branches, gated BRANCH_MANAGE).
type Tab = 'profile' | 'operations' | 'payments' | 'fiscal' | 'security';

export function SettingsManager() {
  const t = useTranslations('settings');
  const { isEdge } = useEdgeMode();
  const [selected, setTab] = useState<Tab>('profile');

  const allTabs: { key: Tab; label: string }[] = [
    { key: 'profile', label: t('profileTab') },
    { key: 'operations', label: t('operationsTab') },
    { key: 'payments', label: t('paymentsTab') },
    { key: 'fiscal', label: t('fiscalTab') },
    { key: 'security', label: t('securityTab') },
  ];
  // HDM-EDGE-1: on the local hub only the HDM tab is available (the hub talks to
  // the device; everything else is cloud-only).
  // FEATURES-1: switched-off features lose their tab.
  const features = useFeatures();
  const featureTabs = allTabs.filter(
    (x) =>
      (x.key !== 'payments' || features.has('ONLINE_PAYMENTS')) &&
      (x.key !== 'fiscal' || features.has('FISCAL_HDM')),
  );
  const tabs = isEdge ? featureTabs.filter((x) => x.key === 'fiscal') : featureTabs;
  const tab: Tab = isEdge ? 'fiscal' : selected;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-gray-900 sm:text-2xl">{t('title')}</h1>

      <Can permission={PERMISSIONS.SETTINGS_MANAGE} scope="restaurant" fallback={
        <p className="rounded-md border border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-500">
          {t('readOnly')}
        </p>
      }>
        <span className="sr-only" />
      </Can>

      <div className="no-scrollbar flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_0_#e5e7eb]">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === item.key
                ? 'border-brand text-brand'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="space-y-4">
          <ProfileTab />
          <BusinessTypeCard />
        </div>
      )}
      {tab === 'operations' && <OperationsTab />}
      {tab === 'payments' && features.has('ONLINE_PAYMENTS') && <PaymentsTab />}
      {tab === 'fiscal' && features.has('FISCAL_HDM') && <FiscalTab />}
      {tab === 'security' && <SecurityTab />}
    </div>
  );
}
