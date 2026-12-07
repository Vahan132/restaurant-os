'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import {
  ReservationResponseSource,
  ReservationResponseStatus,
  type ReservationResponse,
  type ReservationsControllerListStatus,
} from '@/api/generated/model';
import { ReservationFormModal } from '@/components/reservations/reservation-form-modal';
import { ReservationStatusActions } from '@/components/reservations/reservation-status-actions';
import { SourceBadge } from '@/components/reservations/source-badge';
import { Can } from '@/components/auth/can';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/form';
import { PERMISSIONS } from '@/lib/permissions';
import { useReservationActions } from '@/lib/reservations/use-reservation-actions';
import {
  useReservationsByDay,
  useReservationsInvalidation,
  useReservationsLive,
} from '@/lib/reservations/use-reservations-data';
import { useTables } from '@/lib/tables/use-tables-data';
import { formatTimeInTz, todayInTz } from '@/lib/tz';

type StatusFilter = ReservationsControllerListStatus | 'ALL';
type SourceFilter = ReservationResponseSource | 'ALL';
const STATUSES = Object.values(ReservationResponseStatus);
const SOURCES = Object.values(ReservationResponseSource);

const badgeTone = (s: ReservationResponseStatus): 'green' | 'gray' | 'red' | 'amber' | 'blue' => {
  switch (s) {
    case 'SEATED':
    case 'ARRIVED':
      return 'green';
    case 'CONFIRMED':
      return 'blue';
    case 'PENDING':
      return 'amber';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'red';
    default:
      return 'gray';
  }
};

export function DayView({ timezone, writesEnabled }: { timezone: string; writesEnabled: boolean }) {
  const t = useTranslations('reservations');
  const tc = useTranslations('common');
  const invalidate = useReservationsInvalidation();
  const { run: runAction, isPending: actionPending } = useReservationActions();
  const [date, setDate] = useState(() => todayInTz(timezone));
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');

  const { reservations, isLoading, isFetching } = useReservationsByDay(
    date,
    statusFilter === 'ALL' ? undefined : statusFilter,
  );
  const shown = useMemo(
    () => reservations.filter((r) => sourceFilter === 'ALL' || r.source === sourceFilter),
    [reservations, sourceFilter],
  );
  const { tables } = useTables();
  useReservationsLive();

  const tableName = useMemo(() => {
    const map = new Map(tables.map((tb) => [tb.id, tb.name]));
    return (id: string | null) => (id ? (map.get(id) ?? id) : null);
  }, [tables]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ReservationResponse | null>(null);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (r: ReservationResponse) => {
    setEditing(r);
    setFormOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          className={`${inputClass} !w-auto`}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Button size="sm" variant="secondary" onClick={() => setDate(todayInTz(timezone))}>
          {t('today')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void invalidate()}>
          ↻ {t('refresh')}
        </Button>
        <div className="ml-auto">
          <Can permission={PERMISSIONS.RESERVATION_MANAGE}>
            <Button variant="primary" disabled={!writesEnabled} onClick={openCreate}>
              + {t('addReservation')}
            </Button>
          </Can>
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {(['ALL', ...STATUSES] as StatusFilter[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === s
                ? 'border-brand bg-brand text-brand-fg'
                : 'border-line-strong bg-white text-ink-muted hover:text-ink'
            }`}
          >
            {s === 'ALL' ? tc('all') : t(`status.${s}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs font-medium text-gray-400">{t('sourceFilter')}:</span>
        {(['ALL', ...SOURCES] as SourceFilter[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSourceFilter(s)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              sourceFilter === s
                ? 'border-brand bg-brand text-brand-fg'
                : 'border-line-strong bg-white text-ink-muted hover:text-ink'
            }`}
          >
            {s === 'ALL' ? t('allSources') : t(`source${s}`)}
          </button>
        ))}
      </div>

      {!isLoading && shown.length > 0 && (
        <p className="text-sm text-ink-muted">
          {t('daySummary', {
            count: shown.length,
            guests: shown.reduce((s, r) => s + r.guestCount, 0),
          })}
        </p>
      )}

      {/* RES-UI-2: a list with large hanging times, the way a host reads the book. */}
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-canvas" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-muted">{t('noReservations')}</p>
        ) : (
          <ul>
            {shown.map((r) => {
              const newRequest = r.status === 'PENDING' && r.source === 'PUBLIC';
              return (
                <li
                  key={r.id}
                  className={`grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-line px-4 py-3.5 last:border-b-0 sm:grid-cols-[7rem_minmax(0,1fr)_auto] ${
                    newRequest ? 'bg-amber-50' : ''
                  }`}
                >
                  <span className="whitespace-nowrap font-display text-xl font-extrabold tabular-nums leading-tight text-ink sm:text-2xl">
                    {formatTimeInTz(r.reservedAt, timezone)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{r.customerName}</span>
                      <span className="text-sm text-ink-muted">
                        · {t('guestsCount', { count: r.guestCount })} ·{' '}
                        {tableName(r.tableId) ?? (
                          <span className="text-ink-faint">{t('unassigned')}</span>
                        )}
                      </span>
                      {newRequest && <Badge tone="amber">{t('newRequest')}</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span>{r.customerPhone}</span>
                      <Badge tone={badgeTone(r.status)}>{t(`status.${r.status}`)}</Badge>
                      <SourceBadge source={r.source} />
                    </div>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-start justify-end gap-1 sm:col-span-1">
                    {newRequest && (
                      <Can permission={PERMISSIONS.RESERVATION_MANAGE}>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!writesEnabled || actionPending}
                          onClick={() => void runAction('confirm', r.id)}
                        >
                          {t('confirmRequest')}
                        </Button>
                      </Can>
                    )}
                    <ReservationStatusActions
                      reservation={r}
                      writesEnabled={writesEnabled}
                      onEdit={openEdit}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="text-xs text-gray-400">{isFetching ? t('refresh') + '…' : ''}</p>

      {formOpen && (
        <ReservationFormModal
          reservation={editing}
          timezone={timezone}
          defaultDate={date}
          onClose={() => setFormOpen(false)}
        />
      )}
    </div>
  );
}
