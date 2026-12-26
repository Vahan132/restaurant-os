'use client';

import { useTranslations } from 'next-intl';

import { useBusinessType, type BusinessType } from '@/lib/features/use-features';

/** Types whose spaces are mostly timed rooms/stations. */
export function usesTimedSpaces(type: BusinessType): boolean {
  return type === 'ENTERTAINMENT' || type === 'MIXED';
}

/**
 * BIZTYPE-1 — wording for the "tables" screens by kind of business:
 * Restaurant/Bar → "Tables", Entertainment → "Rooms & stations",
 * Mixed → "Tables & rooms". Keys under `tables.venue.<TYPE>` override the
 * plain `tables.*` key.
 */
export function useVenueWords() {
  const t = useTranslations('tables');
  const type = useBusinessType();
  const override = type === 'ENTERTAINMENT' || type === 'MIXED';
  return {
    type,
    w: (key: 'title' | 'tables' | 'addTable' | 'editTable' | 'tableName' | 'seatCapacity' | 'seats') =>
      override ? t(`venue.${type}.${key}`) : t(key),
    /** Nav label key under `nav`. */
    navKey: type === 'ENTERTAINMENT' ? 'tablesEntertainment' : type === 'MIXED' ? 'tablesMixed' : 'tables',
  };
}
