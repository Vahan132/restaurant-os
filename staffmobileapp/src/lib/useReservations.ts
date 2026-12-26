import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  missedCallsControllerDismiss,
  missedCallsControllerHandle,
  missedCallsControllerList,
  reservationsControllerArrive,
  reservationsControllerAssign,
  reservationsControllerCancel,
  reservationsControllerClear,
  reservationsControllerComplete,
  reservationsControllerConfirm,
  reservationsControllerList,
  reservationsControllerNoShow,
  reservationsControllerSeat,
} from '@/api/generated/reservations/reservations';
import type { MissedCallResponse, ReservationResponse } from '@/api/generated/model';
import { normalizeError } from '@/api/mutator';
import { useTranslations } from '@/i18n';
import { toast } from '@/lib/toast';
import { useFloorDataInvalidator } from '@/lib/useActiveOrders';
import { useBranchStore } from '@/stores/branch';

/** YYYY-MM-DD in the device's local time zone. */
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function asList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)) {
    return (raw as { items: T[] }).items;
  }
  return [];
}

export const reservationsKey = (branchId: string | null, date: string) => ['reservations', branchId, date] as const;

export function useReservationsForDay(date: string) {
  const branchId = useBranchStore((s) => s.activeBranchId);
  return useQuery({
    queryKey: reservationsKey(branchId, date),
    queryFn: async ({ signal }) =>
      asList<ReservationResponse>(await reservationsControllerList({ date, limit: 100 }, undefined, signal)).sort(
        (a, b) => a.reservedAt.localeCompare(b.reservedAt),
      ),
    staleTime: 15_000,
  });
}

export function useMissedCalls() {
  const branchId = useBranchStore((s) => s.activeBranchId);
  return useQuery({
    queryKey: ['missedCalls', branchId],
    queryFn: async ({ signal }) =>
      asList<MissedCallResponse>(await missedCallsControllerList({ status: 'NEW', limit: 50 }, undefined, signal)),
    staleTime: 15_000,
    retry: 0,
  });
}

export type ReservationAction = 'confirm' | 'arrive' | 'seat' | 'complete' | 'noShow' | 'cancel';

/** Lifecycle + table actions with toasts and cache invalidation. */
export function useReservationActions() {
  const t = useTranslations('staff.reservations');
  const qc = useQueryClient();
  const invalidateFloor = useFloorDataInvalidator();
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['reservations'] });
    void qc.invalidateQueries({ queryKey: ['missedCalls'] });
    invalidateFloor();
  }, [qc, invalidateFloor]);

  const run = useCallback(
    async (id: string, fn: () => Promise<unknown>) => {
      if (busyId) return false;
      setBusyId(id);
      try {
        await fn();
        toast.success(t('actionDone'));
        return true;
      } catch (e) {
        toast.error(t('actionFailed'), normalizeError(e).message);
        return false;
      } finally {
        setBusyId(null);
        refresh();
      }
    },
    [busyId, refresh, t],
  );

  const act = useCallback(
    (r: ReservationResponse, action: ReservationAction, reason?: string) =>
      run(r.id, () => {
        switch (action) {
          case 'confirm':
            return reservationsControllerConfirm(r.id);
          case 'arrive':
            return reservationsControllerArrive(r.id);
          case 'seat':
            return reservationsControllerSeat(r.id);
          case 'complete':
            return reservationsControllerComplete(r.id);
          case 'noShow':
            return reservationsControllerNoShow(r.id);
          case 'cancel':
            return reservationsControllerCancel(r.id, reason ? { reason } : {});
        }
      }),
    [run],
  );

  const assignTable = useCallback(
    (r: ReservationResponse, tableId: string | null) =>
      run(r.id, () => (tableId ? reservationsControllerAssign(r.id, { tableId }) : reservationsControllerClear(r.id))),
    [run],
  );

  const handleCall = useCallback(
    (c: MissedCallResponse, kind: 'handle' | 'dismiss') =>
      run(c.id, () => (kind === 'handle' ? missedCallsControllerHandle(c.id) : missedCallsControllerDismiss(c.id))),
    [run],
  );

  return { act, assignTable, handleCall, busyId, refresh };
}

/** Which lifecycle actions make sense from a status. */
export function actionsFor(status: ReservationResponse['status']): ReservationAction[] {
  switch (status) {
    case 'PENDING':
      return ['confirm', 'arrive', 'cancel'];
    case 'CONFIRMED':
      return ['arrive', 'seat', 'noShow', 'cancel'];
    case 'ARRIVED':
      return ['seat', 'cancel'];
    case 'SEATED':
      return ['complete'];
    default:
      return [];
  }
}
