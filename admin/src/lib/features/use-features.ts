'use client';

import { useQuery } from '@tanstack/react-query';

import customInstance from '@/api/mutator';
import { useAuthStore } from '@/stores/auth';

/**
 * FEATURES-1 — switchable feature codes (see api/src/shared/features/feature-catalog.ts).
 * A super admin turns them on/off per account; the API refuses switched-off
 * features with 403 FEATURE_DISABLED, so the admin hides them.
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
  | 'AI_ASSISTANT';

/** BIZTYPE-1 — kind of business (defaults + wording, not limits). */
export type BusinessType = 'RESTAURANT' | 'BAR' | 'ENTERTAINMENT' | 'MIXED';

interface EnabledFeaturesResponse {
  enabled: string[];
  /** Absent on older APIs → RESTAURANT. */
  businessType?: BusinessType;
}

/** GET /features (hand-written until the client is regenerated). */
export function useFeatures() {
  const signedIn = useAuthStore((s) => !!s.accessToken);
  const query = useQuery({
    queryKey: ['features'],
    enabled: signedIn,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    meta: { suppressErrorToast: true },
    queryFn: () => customInstance<EnabledFeaturesResponse>({ url: '/features', method: 'GET' }),
  });
  const enabled = query.data ? new Set(query.data.enabled) : null;
  return {
    ...query,
    businessType: (query.data?.businessType ?? 'RESTAURANT') as BusinessType,
    /** Unknown (still loading / older API) counts as on, so nothing flickers away. */
    has: (code: FeatureCode | undefined) => !code || enabled === null || enabled.has(code),
  };
}

export function useFeature(code: FeatureCode | undefined): boolean {
  return useFeatures().has(code);
}

export function useBusinessType(): BusinessType {
  return useFeatures().businessType;
}
