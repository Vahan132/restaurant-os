'use client';

import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { featureForPath } from '@/components/shell/nav-config';
import { useFeatures } from '@/lib/features/use-features';

/**
 * FEATURES-1 — a switched-off feature's pages show a short notice instead of
 * screens that would only fail (the API answers 403 FEATURE_DISABLED).
 */
export function FeatureRouteGate({ children }: { children: ReactNode }) {
  const t = useTranslations('features');
  const pathname = usePathname();
  const features = useFeatures();
  const needed = featureForPath(pathname);
  if (features.has(needed)) return <>{children}</>;
  return <FeatureOffNotice title={t('offTitle')} body={t('offBody')} />;
}

export function FeatureOffNotice({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-lg border border-gray-200 bg-white p-6 text-center shadow-sm">
      <p className="text-base font-semibold text-gray-900">{title}</p>
      <p className="mt-2 text-sm text-gray-600">{body}</p>
    </div>
  );
}
