'use client';

import { Fragment, type ReactNode } from 'react';

import { useRestaurantControllerSettings } from '@/api/generated/restaurant/restaurant';
import { setShowPriceDecimals } from '@/lib/money';

/**
 * PRICE-1 — feeds the restaurant's "show price decimals" setting to the money
 * formatter (`formatMoney` is a plain function called from ~130 places, so the
 * setting lives in the money module rather than in every caller).
 *
 * The page is keyed on the value: flipping the setting re-renders every amount
 * on screen. The default (off) matches the formatter's own default, so nothing
 * remounts on a normal load.
 */
export function PriceDisplayBoundary({ children }: { children: ReactNode }) {
  const { data } = useRestaurantControllerSettings({ query: { staleTime: 5 * 60_000 } });
  // Not in the generated model until the client is regenerated.
  const show = Boolean((data as { showPriceDecimals?: boolean } | undefined)?.showPriceDecimals);
  setShowPriceDecimals(show);
  return <Fragment key={show ? 'decimals' : 'whole'}>{children}</Fragment>;
}
