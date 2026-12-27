'use client';

import { useTranslations } from 'next-intl';
import type { OrderResponse, TableResponse } from '@/api/generated/model';
import { STATUS_TILE } from './statusColors';
import { useMoney } from '@/lib/useMoney';
import { orderItemCount, unsentItemCount } from '@/lib/orders';
import { isRoom, liveHours, roomRate, type RoomTimer } from '@/lib/useRoomTimers';
import { LiveElapsed } from '@/components/rooms/LiveElapsed';
import { useVenueKey } from '@/lib/useFeatures';

interface TableTileProps {
  table: TableResponse;
  /** Open order currently on this table (for the OCCUPIED summary overlay). */
  order?: OrderResponse;
  busy?: boolean;
  /** ROOMS-1: the room's running timer (rooms only). */
  timer?: RoomTimer;
  /** ROOMS-1: current time for the running clock. */
  now?: number;
  onSelect: (table: TableResponse) => void;
}

/** Large, color-coded touch tile. OCCUPIED tiles overlay an order summary. */
export function TableTile({ table, order, busy, timer, now, onSelect }: TableTileProps) {
  const t = useTranslations();
  const { format } = useMoney();
  const venueKey = useVenueKey();

  return (
    <button
      type="button"
      // Only block taps while an action is in flight. DISABLED tables stay tappable
      // so the home can surface an info toast.
      disabled={busy}
      onClick={() => onSelect(table)}
      aria-busy={busy}
      // Long names / amounts wrap inside the tile instead of spilling out of it:
      // every line is capped at the tile's width and may break mid-word.
      className={`relative flex min-h-[124px] min-w-0 select-none flex-col items-center justify-center gap-1 rounded-2xl p-3 text-center text-white shadow-md transition [overflow-wrap:anywhere] active:scale-95 disabled:opacity-70 sm:p-4 [&>span]:max-w-full ${STATUS_TILE[table.status]}`}
    >
      {order?.fiscalStatus === 'FAILED' ? (
        <span
          data-testid="table-fiscal-error"
          title={t('builder.fiscalError')}
          className="absolute right-2 top-2 h-3 w-3 rounded-full bg-red-500 ring-2 ring-white"
        />
      ) : null}
      <span
        className={`font-bold leading-tight ${table.name.length > 10 ? 'text-lg' : 'text-2xl'}`}
      >
        {table.name}
      </span>
      <span className="text-sm font-medium leading-tight opacity-90">
        {isRoom(table)
          ? t('rooms.perHour', { rate: format(roomRate(table)) })
          : t(venueKey('seats', 'home.seats'), { count: table.seatCapacity })}
      </span>
      {timer ? (
        <span
          data-testid="room-tile-timer"
          className="flex flex-wrap items-center justify-center gap-x-1 rounded-lg bg-amber-500 px-2 py-0.5 text-sm font-bold tabular-nums leading-tight text-white"
        >
          <span>
            ⏱ <LiveElapsed startedAt={timer.startedAt} />
          </span>
          <span>
            {format(
              liveHours(timer.startedAt, timer.graceMinutes, now ?? Date.now()) *
                timer.hourlyRateAmount,
            )}
          </span>
        </span>
      ) : null}

      {order ? (
        <span className="mt-1 flex flex-col items-center gap-0.5 rounded-lg bg-black/25 px-2 py-1 text-center">
          <span className="text-sm font-bold leading-tight">
            {t('home.orderNo', { number: order.orderNumber })}
          </span>
          {/* Item count and total sit on one line when they fit, else the total wraps below. */}
          <span className="flex flex-wrap items-center justify-center gap-x-1.5 text-xs font-medium leading-tight opacity-90">
            <span>{t('home.items', { count: orderItemCount(order) })}</span>
            <span className="font-bold">{format(order.totals.totalAmount)}</span>
          </span>
          {unsentItemCount(order) > 0 ? (
            <span
              data-testid="table-unsent"
              className="max-w-full rounded bg-amber-400 px-1.5 py-px text-[11px] font-bold leading-tight text-amber-950"
            >
              {t('builder.unsentTile', { count: unsentItemCount(order) })}
            </span>
          ) : null}
        </span>
      ) : (
        <span className="mt-1 rounded-xl bg-black/20 px-2 py-0.5 text-xs font-semibold uppercase leading-tight tracking-wide">
          {t(`table.status.${table.status}`)}
        </span>
      )}

      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/30">
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-white border-t-transparent" />
        </span>
      ) : null}
    </button>
  );
}
