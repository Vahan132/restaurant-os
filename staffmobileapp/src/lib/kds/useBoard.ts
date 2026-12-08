import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  kdsControllerItemReady,
  kdsControllerOrderReady,
  kdsControllerPreparing,
  kdsControllerTickets,
} from '@/api/generated/kds/kds';
import type { KdsTicketResponse } from '@/api/generated/model';
import { normalizeError } from '@/api/mutator';
import { useBranchStore } from '@/stores/branch';
import { useStationStore, type Station } from '@/stores/station';
import { useRealtime } from '@/lib/realtime/RealtimeProvider';
import { useRealtimeMatch } from '@/lib/realtime/useRealtimeEvent';
import { toast } from '@/lib/toast';
import { useTranslations } from '@/i18n';
import { ticketSentAtMs, type BoardTicket } from './ticket';

const ticketsKey = (station: Station, branchId: string | null) => ['/kds/tickets', station, branchId] as const;

/**
 * Station tickets for the active branch, kept live: any order.* / kds:ticket.*
 * event or a reconnect refetches (the HTTP read model is canonical). A 20s poll
 * is the safety net for flaky Wi-Fi. Chimes when the board gains an order.
 */
export function useBoard(station: Station) {
  const branchId = useBranchStore((s) => s.activeBranchId);
  const muted = useStationStore((s) => s.muted);
  const qc = useQueryClient();
  const { reconnectCount } = useRealtime();
  const key = ticketsKey(station, branchId);

  const q = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => kdsControllerTickets(station, undefined, signal) as Promise<KdsTicketResponse[]>,
    staleTime: 5_000,
    refetchInterval: 20_000,
  });

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, station, branchId]);

  useRealtimeMatch((e) => e.startsWith('order.') || e.startsWith('kds:ticket.'), invalidate);
  useEffect(() => {
    if (reconnectCount > 0) invalidate();
  }, [reconnectCount, invalidate]);

  // Chime when a new order appears (seeded silently on first load / re-pin).
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    seen.current = null;
  }, [station, branchId]);
  useEffect(() => {
    const data = q.data;
    if (!data) return;
    const ids = new Set(data.map((t) => t.orderId));
    if (seen.current === null) {
      seen.current = ids;
      return;
    }
    let gained = false;
    for (const id of ids) if (!seen.current.has(id)) gained = true;
    seen.current = ids;
    if (gained && !muted) {
      Vibration.vibrate([0, 250, 120, 250]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    }
  }, [q.dataUpdatedAt, q.data, muted]);

  const tickets = useMemo<BoardTicket[]>(
    () =>
      (q.data ?? [])
        .map((t) => ({ ...t, station, key: `${station}:${t.orderId}` }))
        .sort((a, b) => ticketSentAtMs(a) - ticketSentAtMs(b)),
    [q.data, station],
  );

  return { ...q, tickets, invalidate };
}

export function useTicketActions(station: Station) {
  const t = useTranslations('kds.board');
  const qc = useQueryClient();
  const branchId = useBranchStore((s) => s.activeBranchId);
  const [pending, setPending] = useState<Set<string>>(new Set());

  const refetch = () => qc.invalidateQueries({ queryKey: ticketsKey(station, branchId) });
  const onError = (e: unknown) => toast.error(normalizeError(e).message || t('actionError'));

  const track = (id: string, on: boolean) =>
    setPending((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const opts = {
    onMutate: (id: string) => track(id, true),
    onSettled: (_d: unknown, _e: unknown, id: string) => {
      track(id, false);
      void refetch();
    },
    onError,
  };
  const start = useMutation({ mutationFn: (itemId: string) => kdsControllerPreparing(itemId), ...opts });
  const ready = useMutation({ mutationFn: (itemId: string) => kdsControllerItemReady(itemId), ...opts });
  const orderReady = useMutation({ mutationFn: (orderId: string) => kdsControllerOrderReady(orderId), ...opts });

  return {
    startItem: (id: string) => start.mutate(id),
    readyItem: (id: string) => ready.mutate(id),
    readyOrder: (id: string) => orderReady.mutate(id),
    pending,
  };
}
