'use client';

import { useQuery } from '@tanstack/react-query';
import apiRequest from '@/api/mutator';
import { useAuthStore } from '@/stores/auth';

/**
 * FEATURES-1 — switchable features of this account (see the API's
 * feature-catalog.ts). Switched-off features are hidden; the API refuses them
 * with 403 FEATURE_DISABLED. Hand-written until the client is regenerated.
 */
export type FeatureCode =
  | 'KDS'
  | 'QR_MENU'
  | 'RESERVATIONS'
  | 'ROOMS'
  | 'FISCAL_HDM'
  | 'ONLINE_PAYMENTS'
  | 'EDGE_HUB'
  | 'INVENTORY'
  | 'EXPENSES'
  | 'SALES_IMPORT'
  | 'AUDIT_LOG'
  | 'CUSTOM_ROLES'
  | 'CONSUMER_APP'
  | 'AI_ASSISTANT'
  /** APPFN-1: per-item "served" on the POS order screen. */
  | 'POS_SERVED';

/** BIZTYPE-1 — kind of business (wording + home layout; not limits). */
export type BusinessType = 'RESTAURANT' | 'BAR' | 'ENTERTAINMENT' | 'MIXED';

export function useFeatures() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const query = useQuery({
    queryKey: ['features'],
    enabled: Boolean(accessToken),
    staleTime: 60_000,
    queryFn: () =>
      apiRequest<{ enabled: string[]; businessType?: BusinessType }>({ url: '/features', method: 'GET' }),
  });
  const enabled = query.data ? new Set(query.data.enabled) : null;
  /** Unknown (loading / older hub) counts as on, so nothing flickers away. */
  const has = (code: FeatureCode) => enabled === null || enabled.has(code);
  const businessType: BusinessType = query.data?.businessType ?? 'RESTAURANT';
  return { ...query, has, businessType };
}

export function useFeature(code: FeatureCode): boolean {
  return useFeatures().has(code);
}

/**
 * BIZTYPE-1 — message key for the venue: `venue.<TYPE>.<key>` for entertainment
 * and mixed places, else the given default key.
 */
export function useVenueKey(): (key: 'title' | 'seats', fallback: string) => string {
  const { businessType } = useFeatures();
  return (key, fallback) =>
    businessType === 'ENTERTAINMENT' || businessType === 'MIXED' ? `venue.${businessType}.${key}` : fallback;
}
