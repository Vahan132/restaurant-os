'use client';

import { useCallback } from 'react';
import { useLocale } from 'next-intl';
import { useRestaurantControllerProfile } from '@/api/generated/restaurant/restaurant';
import { useAuthStore } from '@/stores/auth';
import { useSettings } from '@/lib/useSettings';
import { formatMoney, toMinor, fromMinor } from '@/lib/money';

const DEFAULT_CURRENCY = 'AMD';

/**
 * Caches the restaurant's currency (GET /restaurant) and exposes money helpers
 * bound to that currency + the active locale. Reused by P3–P5.
 */
export function useCurrency(): string {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { data } = useRestaurantControllerProfile({
    query: {
      enabled: Boolean(accessToken),
      staleTime: Infinity, // currency rarely changes within a session
    },
  });
  return data?.currency ?? DEFAULT_CURRENCY;
}

export function useMoney() {
  const currency = useCurrency();
  const locale = useLocale();
  // PRICE-1: admin setting, off by default (whole amounts). Not in the
  // generated model until the client is regenerated.
  const { data: settings } = useSettings();
  const showDecimals = Boolean(
    (settings as { showPriceDecimals?: boolean } | undefined)?.showPriceDecimals,
  );

  const format = useCallback(
    (minor: number) => formatMoney(minor, currency, locale, showDecimals),
    [currency, locale, showDecimals],
  );
  const toMinorUnits = useCallback((major: number) => toMinor(major, currency), [currency]);
  const fromMinorUnits = useCallback((minor: number) => fromMinor(minor, currency), [currency]);

  return { currency, format, toMinor: toMinorUnits, fromMinor: fromMinorUnits, showDecimals };
}
