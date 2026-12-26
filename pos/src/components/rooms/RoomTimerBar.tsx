'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ApiError } from '@/api/mutator';
import type { TableResponse } from '@/api/generated/model';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Can, PERMISSIONS } from '@/lib/permissions';
import { toast } from '@/lib/toast';
import { useMoney } from '@/lib/useMoney';
import { LiveElapsed } from './LiveElapsed';
import {
  liveHours,
  roomGrace,
  roomRate,
  useNow,
  useRoomTimerActions,
  useRoomTimers,
} from '@/lib/useRoomTimers';

/**
 * ROOMS-1 — the clock of an hourly room, shown on its order and checkout.
 * Running: elapsed time, hours so far and the amount; Stop adds the time to
 * the bill. Stopped: Start begins a new run on the same bill.
 */
export function RoomTimerBar({ table, compact = false }: { table: TableResponse; compact?: boolean }) {
  const t = useTranslations('rooms');
  const { format } = useMoney();
  const now = useNow(15_000);
  const { byTable } = useRoomTimers();
  const actions = useRoomTimerActions();
  const [confirm, setConfirm] = useState<'stop' | 'discard' | null>(null);
  const timer = byTable.get(table.id);
  const busy = actions.start.isPending || actions.stop.isPending || actions.discard.isPending;

  const rate = timer?.hourlyRateAmount ?? roomRate(table);
  const hours = timer ? liveHours(timer.startedAt, timer.graceMinutes, now) : 0;

  async function run(kind: 'start' | 'stop' | 'discard') {
    setConfirm(null);
    try {
      const r = await actions[kind].mutateAsync(table.id);
      if (kind === 'stop') toast.success(t('stopped', { hours: r.hours, amount: format(r.amount) }));
      if (kind === 'start') toast.success(t('started'));
      if (kind === 'discard') toast.info(t('discarded'));
    } catch (err) {
      toast.error(t('failed'), (err as ApiError)?.message);
    }
  }

  return (
    <div
      data-testid="room-timer-bar"
      className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 ${compact ? 'py-2' : 'py-3'} ${
        timer ? 'border-amber-200 bg-amber-50' : 'border-gray-200 bg-white'
      }`}
    >
      <div className="flex items-center gap-3">
        <span
          className={`inline-block h-3 w-3 rounded-full ${timer ? 'animate-pulse bg-amber-500' : 'bg-gray-300'}`}
        />
        {timer ? (
          <div>
            <p className="text-xl font-bold tabular-nums text-gray-900">
              <LiveElapsed startedAt={timer.startedAt} />
              <span className="ml-2 text-base font-semibold text-amber-800">
                {t('hoursSoFar', { count: hours })} · {format(hours * rate)}
              </span>
            </p>
            <p className="text-xs text-gray-600">
              {t('rateLine', {
                rate: format(rate),
                since: new Date(timer.startedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }),
              })}
              {timer.graceMinutes > 0 ? ` · ${t('grace', { minutes: timer.graceMinutes })}` : ''}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-base font-semibold text-gray-900">{t('notRunning')}</p>
            <p className="text-xs text-gray-600">
              {t('rateOnly', { rate: format(rate) })}
              {roomGrace(table) > 0 ? ` · ${t('grace', { minutes: roomGrace(table) })}` : ''}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {timer ? (
          <>
            <Can perform={PERMISSIONS.ORDER_CANCEL}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirm('discard')}
                className="min-h-tap select-none rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700 active:scale-95 disabled:opacity-50"
              >
                {t('discard')}
              </button>
            </Can>
            <Can perform={PERMISSIONS.ORDER_EDIT}>
              <button
                type="button"
                data-testid="room-timer-stop"
                disabled={busy}
                onClick={() => setConfirm('stop')}
                className="min-h-tap select-none rounded-xl bg-amber-600 px-5 text-base font-bold text-white active:scale-95 disabled:opacity-50"
              >
                {t('stop')}
              </button>
            </Can>
          </>
        ) : (
          <Can perform={PERMISSIONS.ORDER_CREATE}>
            <button
              type="button"
              data-testid="room-timer-start"
              disabled={busy}
              onClick={() => void run('start')}
              className="min-h-tap select-none rounded-xl bg-emerald-600 px-5 text-base font-bold text-white active:scale-95 disabled:opacity-50"
            >
              {t('start')}
            </button>
          </Can>
        )}
      </div>

      <ConfirmDialog
        open={confirm === 'stop'}
        title={t('stopTitle')}
        body={t('stopBody', { hours, amount: format(hours * rate) })}
        confirmLabel={t('stop')}
        onConfirm={() => void run('stop')}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'discard'}
        title={t('discardTitle')}
        body={t('discardBody')}
        confirmLabel={t('discard')}
        onConfirm={() => void run('discard')}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
