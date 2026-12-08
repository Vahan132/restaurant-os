'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';

import { customInstance } from '@/api/mutator';
import { useEdgeNodesControllerListNodes } from '@/api/generated/edge-nodes/edge-nodes';

import { useLowStockAlertsControllerList } from '@/api/generated/inventory-alerts/inventory-alerts';
import { useItemsControllerList } from '@/api/generated/menu-items/menu-items';
import {
  ItemsControllerListAvailability,
  LowStockAlertsControllerListStatus,
  MissedCallsControllerListStatus,
  ReservationsControllerListStatus,
  type EdgeNodeResponse,
  type LowStockAlertResponse,
  type MenuItemResponse,
  type MissedCallResponse,
  type ReservationResponse,
} from '@/api/generated/model';
import {
  useMissedCallsControllerList,
  useReservationsControllerList,
} from '@/api/generated/reservations/reservations';
import type { IconName } from '@/components/ui/icons';
import { useAnyPermission } from '@/lib/auth/use-permission';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useFeatures } from '@/lib/features/use-features';
import { isOffline } from '@/lib/hubs/status';
import { itemDisplayName } from '@/lib/inventory/display-name';
import { normalizeList } from '@/lib/normalize-list';
import { PERMISSIONS } from '@/lib/permissions';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import type { StaffPinStatus } from '@/lib/staff-pins/pin-status';
import { useActiveBranchStore } from '@/stores/active-branch';
import { todayInTz } from '@/lib/tz';

export type AttentionTone = 'bad' | 'warn' | 'info';

export interface AttentionItem {
  id: string;
  tone: AttentionTone;
  icon: IconName;
  /** Section colour of the page it opens. */
  color: string;
  title: string;
  detail: string;
  href: string;
}

const COLORS = {
  service: '#BE4D2B',
  menu: '#B7791F',
  inventory: '#2F6F5E',
  setup: '#5B5560',
} as const;

const names = (list: string[], max = 3): string =>
  list.length <= max ? list.join(', ') : `${list.slice(0, max).join(', ')} +${list.length - max}`;

/**
 * HOME-2 — "Needs attention": things from every section that want a person
 * now. Each source is fetched only when the user holds the permission and the
 * feature is on, so nobody gets a 403 or sees work that isn't theirs. Uses the
 * active branch (X-Branch-Id) like the pages each item links to.
 */
export function useAttention(): { items: AttentionItem[]; loading: boolean } {
  const t = useTranslations('home.attention');
  const locale = useLocale();
  const features = useFeatures();
  const { isEdge } = useEdgeMode();
  const { data: restaurant } = useRestaurant();
  const today = todayInTz(restaurant?.timezone ?? 'UTC');

  const canHubs =
    useAnyPermission([PERMISSIONS.EDGE_MANAGE], 'restaurant') &&
    features.has('EDGE_HUB') &&
    !isEdge;
  const canStock =
    useAnyPermission([PERMISSIONS.INVENTORY_READ]) && features.has('INVENTORY') && !isEdge;
  const canPins = useAnyPermission([PERMISSIONS.STAFF_PIN_MANAGE], 'restaurant');
  const canBookings =
    useAnyPermission([PERMISSIONS.RESERVATION_MANAGE]) && features.has('RESERVATIONS');
  const canStop = useAnyPermission([PERMISSIONS.MENU_MANAGE, PERMISSIONS.MENU_STOP_LIST]);

  const branchId = useActiveBranchStore((s) => s.activeBranchId);
  const quiet = { suppressErrorToast: true };

  const hubsQ = useEdgeNodesControllerListNodes({
    query: { enabled: canHubs, refetchInterval: 60_000, meta: quiet },
  });
  const lowQ = useLowStockAlertsControllerList(
    { status: LowStockAlertsControllerListStatus.OPEN, limit: 100 },
    { query: { enabled: canStock, refetchInterval: 60_000, meta: quiet } },
  );
  // Same endpoint as the Staff PINs page, but only for those who may unlock.
  const pinsQ = useQuery({
    queryKey: ['staff-pin-status', branchId],
    enabled: canPins && branchId !== null,
    refetchInterval: 60_000,
    meta: quiet,
    queryFn: async (): Promise<StaffPinStatus[]> => {
      const res = await customInstance<StaffPinStatus[] | { items?: StaffPinStatus[] }>({
        url: '/staff-pins/status',
        method: 'GET',
      });
      return Array.isArray(res) ? res : (res?.items ?? []);
    },
  });
  const pendingQ = useReservationsControllerList(
    { date: today, status: ReservationsControllerListStatus.PENDING, limit: 100 },
    { query: { enabled: canBookings && !!restaurant, refetchInterval: 60_000, meta: quiet } },
  );
  const callsQ = useMissedCallsControllerList(
    { status: MissedCallsControllerListStatus.NEW },
    { query: { enabled: canBookings, refetchInterval: 60_000, meta: quiet } },
  );
  const stopQ = useItemsControllerList(
    { availability: ItemsControllerListAvailability.UNAVAILABLE, limit: 100 },
    { query: { enabled: canStop, refetchInterval: 60_000, meta: quiet } },
  );

  const items = useMemo(() => {
    const out: AttentionItem[] = [];
    const now = Date.now();

    if (canHubs) {
      const offline = normalizeList<EdgeNodeResponse>(hubsQ.data).items.filter((h) =>
        isOffline(h, now),
      );
      if (offline.length)
        out.push({
          id: 'hubs',
          tone: 'bad',
          icon: 'server',
          color: COLORS.setup,
          title: t('hubsOffline', { count: offline.length }),
          detail: t('hubsOfflineDetail', { names: names(offline.map((h) => h.name)) }),
          href: '/hubs',
        });
    }

    if (canStock) {
      const alerts = normalizeList<LowStockAlertResponse>(lowQ.data).items;
      if (alerts.length) {
        const out0 = alerts.filter((a) => a.onHandBase <= 0).length;
        out.push({
          id: 'lowStock',
          tone: out0 ? 'bad' : 'warn',
          icon: 'box',
          color: COLORS.inventory,
          title: out0
            ? t('stockOut', { out: out0, low: alerts.length - out0 })
            : t('stockLow', { count: alerts.length }),
          detail: names(alerts.map((a) => itemDisplayName(a, locale))),
          href: '/inventory/stock',
        });
      }
    }

    if (canPins && pinsQ.data) {
      const locked = pinsQ.data.filter((p) => p.locked);
      if (locked.length)
        out.push({
          id: 'pins',
          tone: 'warn',
          icon: 'key',
          color: COLORS.setup,
          title: t('pinsLocked', { count: locked.length }),
          detail: names(locked.map((p) => p.fullName)),
          href: '/staff-pins',
        });
    }

    if (canBookings) {
      const pending = normalizeList<ReservationResponse>(pendingQ.data).items;
      if (pending.length)
        out.push({
          id: 'bookings',
          tone: 'info',
          icon: 'calendar',
          color: COLORS.service,
          title: t('bookingsPending', { count: pending.length }),
          detail: t('bookingsPendingDetail'),
          href: '/reservations',
        });
      const calls = normalizeList<MissedCallResponse>(callsQ.data).items;
      if (calls.length)
        out.push({
          id: 'calls',
          tone: 'info',
          icon: 'bell',
          color: COLORS.service,
          title: t('missedCalls', { count: calls.length }),
          detail: t('missedCallsDetail'),
          href: '/reservations',
        });
    }

    if (canStop) {
      const stopped = normalizeList<MenuItemResponse>(stopQ.data).items;
      if (stopped.length)
        out.push({
          id: 'stop',
          tone: 'warn',
          icon: 'tag',
          color: COLORS.menu,
          title: t('stopList', { count: stopped.length }),
          detail: names(stopped.map((m) => m.name)),
          href: '/menu',
        });
    }

    return out;
  }, [
    canHubs,
    canStock,
    canPins,
    canBookings,
    canStop,
    hubsQ.data,
    lowQ.data,
    pinsQ.data,
    pendingQ.data,
    callsQ.data,
    stopQ.data,
    t,
    locale,
  ]);

  const loading =
    (canStock && lowQ.isLoading) ||
    (canStop && stopQ.isLoading) ||
    (canBookings && pendingQ.isLoading);
  return { items, loading };
}
