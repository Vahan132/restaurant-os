'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiRequest from '@/api/mutator';
import type { TableResponse } from '@/api/generated/model';
import { useAuthStore } from '@/stores/auth';
import { useFeature } from '@/lib/useFeatures';

/**
 * ROOMS-1 — hourly rooms. A room is a table with kind ROOM and an hourly rate;
 * its timer runs on the room's open order and stopping it adds
 * "<room> · time" (hours x rate) to that bill. Hand-written client.
 */
export interface RoomTimer {
  id: string;
  tableId: string;
  orderId: string;
  startedAt: string;
  stoppedAt: string | null;
  hourlyRateAmount: number;
  graceMinutes: number;
  hours: number;
  amount: number;
  discarded: boolean;
}

interface RoomFields {
  kind?: string;
  hourlyRateAmount?: number | null;
  graceMinutes?: number;
}

export function isRoom(table: TableResponse | undefined | null): boolean {
  return (table as RoomFields | undefined)?.kind === 'ROOM';
}

export function roomRate(table: TableResponse | undefined | null): number {
  return (table as RoomFields | undefined)?.hourlyRateAmount ?? 0;
}

export function roomGrace(table: TableResponse | undefined | null): number {
  return (table as RoomFields | undefined)?.graceMinutes ?? 0;
}

const KEY = ['rooms', 'timers'] as const;

/** Running timers of the branch, keyed by table id (polled; rooms are few). */
export function useRoomTimers() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const enabled = useFeature('ROOMS');
  const query = useQuery({
    queryKey: KEY,
    enabled: Boolean(accessToken) && enabled,
    refetchInterval: 30_000,
    queryFn: () => apiRequest<RoomTimer[]>({ url: '/rooms/timers', method: 'GET' }),
  });
  const byTable = new Map((query.data ?? []).map((t) => [t.tableId, t]));
  return { ...query, byTable };
}

export function useRoomTimerActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? '').startsWith('/orders') });
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? '').startsWith('/tables') });
  };
  const call = (tableId: string, action: 'start' | 'stop' | 'discard') =>
    apiRequest<RoomTimer>({ url: `/rooms/${tableId}/timer/${action}`, method: 'POST' });
  const start = useMutation({ mutationFn: (tableId: string) => call(tableId, 'start'), onSuccess: done });
  const stop = useMutation({ mutationFn: (tableId: string) => call(tableId, 'stop'), onSuccess: done });
  const discard = useMutation({ mutationFn: (tableId: string) => call(tableId, 'discard'), onSuccess: done });
  return { start, stop, discard };
}

/** Hours charged so far — mirrors the API (per started hour, grace, min 1). */
export function liveHours(startedAt: string, graceMinutes: number, now: number): number {
  const minutes = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60_000));
  const full = Math.floor(minutes / 60);
  const extra = minutes - full * 60;
  return Math.max(1, extra > graceMinutes ? full + 1 : full);
}

/** "1:07:42" (h:mm:ss) elapsed — live to the second. */
export function elapsedLabel(startedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Re-render every `ms` so running clocks tick. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
