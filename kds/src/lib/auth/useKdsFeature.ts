'use client';

import { useQuery } from '@tanstack/react-query';
import customInstance from '@/api/mutator';

/**
 * FEATURES-1 — false only when the account's plan (or a super-admin switch)
 * turned the kitchen display off. Unknown (loading / older hub) counts as on.
 */
export function useKdsFeatureEnabled(): boolean {
  const query = useQuery({
    queryKey: ['features'],
    staleTime: 60_000,
    retry: 1,
    queryFn: () => customInstance<{ enabled: string[] }>({ url: '/features', method: 'GET' }),
  });
  return query.data ? query.data.enabled.includes('KDS') : true;
}
