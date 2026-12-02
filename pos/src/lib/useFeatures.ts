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
  | 'CONSUMER_APP';

export function useFeatures() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const query = useQuery({
    queryKey: ['features'],
    enabled: Boolean(accessToken),
    staleTime: 60_000,
    queryFn: () => apiRequest<{ enabled: string[] }>({ url: '/features', method: 'GET' }),
  });
  const enabled = query.data ? new Set(query.data.enabled) : null;
  /** Unknown (loading / older hub) counts as on, so nothing flickers away. */
  const has = (code: FeatureCode) => enabled === null || enabled.has(code);
  return { ...query, has };
}

export function useFeature(code: FeatureCode): boolean {
  return useFeatures().has(code);
}
