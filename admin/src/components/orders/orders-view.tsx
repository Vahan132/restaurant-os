'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import {
  getOrdersControllerListQueryKey,
  useOrdersControllerList,
} from '@/api/generated/orders/orders';
import {
  OrdersControllerListIncludeInactive,
  OrdersControllerListStatus,
  type OrderResponse,
  type OrdersControllerListParams,
  type TableResponse,
} from '@/api/generated/model';
import { useTablesControllerList } from '@/api/generated/tables/tables';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { Icon } from '@/components/ui/icons';
import { useAnyPermission } from '@/lib/auth/use-permission';
import { formatMoney } from '@/lib/money';
import { normalizeList } from '@/lib/normalize-list';
import { PERMISSIONS } from '@/lib/permissions';
import { useRealtimeEvent } from '@/lib/realtime/use-realtime-event';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import { formatDateTimeInTz, formatTimeInTz } from '@/lib/tz';

type Filter = 'open' | 'closed' | 'cancelled' | 'all';
type Tone = 'green' | 'gray' | 'red' | 'amber' | 'blue';

const PAGE = 50;
const STATUS_TONE: Record<string, Tone> = {
  DRAFT: 'gray',
  SENT_TO_KITCHEN: 'amber',
  PREPARING: 'amber',
  READY: 'blue',
  SERVED: 'blue',
  CLOSED: 'green',
  CANCELLED: 'red',
};
const PAY_TONE: Record<string, Tone> = { UNPAID: 'gray', PARTIALLY_PAID: 'amber', PAID: 'green' };

const minutesSince = (iso: string | undefined, now: number): number | null =>
  iso ? Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000)) : null;

/**
 * ORDERS-UI-1 — every check in the active branch: open ones live (refreshed
 * by the realtime order events), closed and cancelled ones page by page.
 * Read-only: taking payment, moving or voiding stays on the POS.
 */
export function OrdersView() {
  const t = useTranslations('ordersPage');
  const tn = useTranslations('nav');
  const qc = useQueryClient();
  const canView = useAnyPermission([PERMISSIONS.ORDER_CREATE, PERMISSIONS.ORDER_EDIT]);
  const { data: restaurant } = useRestaurant();
  const tz = restaurant?.timezone ?? 'UTC';
  const [filter, setFilter] = useState<Filter>('open');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OrderResponse | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const params: OrdersControllerListParams = useMemo(() => {
    if (filter === 'open') return { limit: 100 };
    const base = { includeInactive: OrdersControllerListIncludeInactive.true, limit: PAGE, page };
    if (filter === 'closed') return { ...base, status: OrdersControllerListStatus.CLOSED };
    if (filter === 'cancelled') return { ...base, status: OrdersControllerListStatus.CANCELLED };
    return base;
  }, [filter, page]);

  const listQ = useOrdersControllerList(params, { query: { enabled: canView } });
  const { items: orders, pagination } = normalizeList<OrderResponse>(listQ.data);
  const tablesQ = useTablesControllerList(undefined, {
    query: { enabled: canView, staleTime: 60_000, meta: { suppressErrorToast: true } },
  });
  const tableName = useMemo(() => {
    const m = new Map<string, string>();
    for (const tb of normalizeList<TableResponse>(tablesQ.data).items) m.set(tb.id, tb.name);
    return (id: string | null) => (id ? (m.get(id) ?? '—') : null);
  }, [tablesQ.data]);

  useRealtimeEvent(
    'order.updated',
    () => void qc.invalidateQueries({ queryKey: getOrdersControllerListQueryKey().slice(0, 1) }),
  );

  // Keep the open drawer in step with live updates.
  useEffect(() => {
    if (!selected) return;
    const fresh = orders.find((o) => o.id === selected.id);
    if (fresh && fresh !== selected) setSelected(fresh);
  }, [orders, selected]);

  if (!canView) {
    return <p className="text-sm text-ink-muted">{t('noAccess')}</p>;
  }

  const currency = restaurant?.currency ?? orders[0]?.totals.currency ?? 'USD';
  const openValue = orders.reduce((s, o) => s + o.totals.totalAmount, 0);
  const ages = orders
    .map((o) => minutesSince(o.createdAt, now))
    .filter((m): m is number => m !== null);
  const longest = ages.length ? Math.max(...ages) : null;
  const longestOrder =
    longest === null ? null : orders.find((o) => minutesSince(o.createdAt, now) === longest);
  const place = (o: OrderResponse) => tableName(o.tableId) ?? t(`type.${o.type}`);

  const FILTERS: Filter[] = ['open', 'closed', 'cancelled', 'all'];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold text-ink">{tn('orders')}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{t('subtitle')}</p>
        </div>
        <span className="flex items-center gap-2 text-xs text-ink-muted">
          <span className="h-2 w-2 animate-pulse rounded-full bg-green-600" aria-hidden />
          {t('live')}
        </span>
      </div>

      {filter === 'open' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {[
            [t('openChecks'), String(orders.length), ''],
            [t('openValue'), formatMoney(openValue, currency), ''],
            [
              t('longestOpen'),
              longest === null ? '—' : t('minutes', { count: longest }),
              longestOrder ? place(longestOrder) : '',
            ],
          ].map(([k, v, s]) => (
            <div key={k} className="rounded-xl border border-line bg-white p-4">
              <p className="text-xs font-semibold text-ink-muted">{k}</p>
              <p className="mt-1 whitespace-nowrap font-display text-2xl font-extrabold tabular-nums text-ink">
                {v}
              </p>
              {s && <p className="text-xs text-ink-muted">{s}</p>}
            </div>
          ))}
        </div>
      )}

      <div
        role="group"
        aria-label={t('show')}
        className="inline-flex flex-wrap overflow-hidden rounded-xl border border-line-strong bg-white"
      >
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
            className={`px-3.5 py-2 text-sm font-semibold ${
              filter === f ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {t(`filter.${f}`)}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-canvas text-left text-xs text-ink-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold">{t('col.check')}</th>
              <th className="px-4 py-2.5 font-semibold">{t('col.where')}</th>
              <th className="px-4 py-2.5 font-semibold">{t('col.opened')}</th>
              <th className="px-4 py-2.5 text-right font-semibold">{t('col.items')}</th>
              <th className="px-4 py-2.5 text-right font-semibold">{t('col.total')}</th>
              <th className="px-4 py-2.5 font-semibold">{t('col.payment')}</th>
              <th className="px-4 py-2.5 font-semibold">{t('col.status')}</th>
            </tr>
          </thead>
          <tbody>
            {listQ.isLoading &&
              [0, 1, 2].map((i) => (
                <tr key={i} className="border-t border-line">
                  <td colSpan={7} className="px-4 py-3">
                    <div className="h-5 animate-pulse rounded bg-canvas" />
                  </td>
                </tr>
              ))}
            {!listQ.isLoading && orders.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-ink-muted">
                  {t(`empty.${filter}`)}
                </td>
              </tr>
            )}
            {orders.map((o) => {
              const age = minutesSince(o.createdAt, now);
              const isOpen = !o.closedAt && o.status !== 'CLOSED' && o.status !== 'CANCELLED';
              return (
                <tr
                  key={o.id}
                  tabIndex={0}
                  onClick={() => setSelected(o)}
                  onKeyDown={(e) => e.key === 'Enter' && setSelected(o)}
                  className="cursor-pointer border-t border-line hover:bg-canvas focus:bg-canvas focus:outline-none"
                >
                  <td className="px-4 py-3 font-mono font-semibold text-ink">#{o.orderNumber}</td>
                  <td className="px-4 py-3 text-ink">{place(o)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                    {o.createdAt ? formatTimeInTz(o.createdAt, tz) : '—'}
                    {isOpen && age !== null && (
                      <span
                        className={`ml-2 text-xs ${age > 45 ? 'font-semibold text-red-700' : ''}`}
                      >
                        {t('minutes', { count: age })}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">
                    {o.items.reduce((s, i) => s + (i.status === 'CANCELLED' ? 0 : i.quantity), 0)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-ink">
                    {formatMoney(o.totals.totalAmount, o.totals.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={PAY_TONE[o.paymentStatus] ?? 'gray'}>
                      {t(`pay.${o.paymentStatus}`)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[o.status] ?? 'gray'}>{t(`status.${o.status}`)}</Badge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filter !== 'open' && (page > 1 || pagination?.hasNext) && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-ink-muted">{t('page', { page })}</span>
          <div className="flex gap-2">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              {t('previous')}
            </Button>
            <Button size="sm" disabled={!pagination?.hasNext} onClick={() => setPage((p) => p + 1)}>
              {t('next')}
            </Button>
          </div>
        </div>
      )}

      <Drawer
        open={!!selected}
        title={
          selected ? t('drawerTitle', { number: selected.orderNumber, where: place(selected) }) : ''
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <Badge tone={STATUS_TONE[selected.status] ?? 'gray'}>
                {t(`status.${selected.status}`)}
              </Badge>
              <Badge tone={PAY_TONE[selected.paymentStatus] ?? 'gray'}>
                {t(`pay.${selected.paymentStatus}`)}
              </Badge>
              {selected.fiscalStatus && (
                <Badge
                  tone={
                    selected.fiscalStatus === 'OK'
                      ? 'green'
                      : selected.fiscalStatus === 'FAILED'
                        ? 'red'
                        : 'amber'
                  }
                >
                  {t(`fiscal.${selected.fiscalStatus}`)}
                </Badge>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-ink-muted">{t('col.opened')}</dt>
                <dd className="text-ink">
                  {selected.createdAt ? formatDateTimeInTz(selected.createdAt, tz) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">{t('closed')}</dt>
                <dd className="text-ink">
                  {selected.closedAt ? formatDateTimeInTz(selected.closedAt, tz) : '—'}
                </dd>
              </div>
            </dl>

            <ul className="divide-y divide-line rounded-xl border border-line">
              {selected.items.map((i) => (
                <li
                  key={i.id}
                  className={`grid grid-cols-[2.5rem_minmax(0,1fr)_auto] gap-2 px-3 py-2.5 text-sm ${
                    i.status === 'CANCELLED' ? 'text-ink-faint line-through' : 'text-ink'
                  }`}
                >
                  <span className="font-mono tabular-nums">{i.quantity}×</span>
                  <span className="min-w-0">
                    {i.nameSnapshot}
                    {i.modifiers.length > 0 && (
                      <span className="block text-xs text-ink-muted">
                        {i.modifiers.map((m) => m.nameSnapshot).join(', ')}
                      </span>
                    )}
                    {i.note && (
                      <span className="block text-xs italic text-ink-muted">{i.note}</span>
                    )}
                  </span>
                  <span className="whitespace-nowrap text-right font-mono tabular-nums">
                    {formatMoney(i.lineTotalAmount, selected.totals.currency)}
                  </span>
                </li>
              ))}
              {selected.items.length === 0 && (
                <li className="px-3 py-3 text-sm text-ink-muted">{t('noItems')}</li>
              )}
            </ul>

            <dl className="space-y-1.5 rounded-xl bg-canvas p-4 text-sm">
              {[
                [t('subtotal'), selected.totals.subtotalAmount],
                ...(selected.totals.discountAmount
                  ? [[t('discount'), -selected.totals.discountAmount] as [string, number]]
                  : []),
                ...(selected.totals.serviceFeeAmount
                  ? [[t('service'), selected.totals.serviceFeeAmount] as [string, number]]
                  : []),
              ].map(([k, v]) => (
                <div key={k as string} className="flex justify-between text-ink-muted">
                  <dt>{k}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatMoney(v as number, selected.totals.currency)}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-line pt-1.5 font-bold text-ink">
                <dt>{t('total')}</dt>
                <dd className="font-mono tabular-nums">
                  {formatMoney(selected.totals.totalAmount, selected.totals.currency)}
                </dd>
              </div>
            </dl>

            {selected.payments.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold text-ink-muted">{t('payments')}</h3>
                <ul className="space-y-1.5 text-sm">
                  {selected.payments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-3">
                      <span
                        className={
                          p.state === 'VOIDED' ? 'text-ink-faint line-through' : 'text-ink'
                        }
                      >
                        {t(`method.${p.method}`)} · {formatTimeInTz(p.createdAt, tz)}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(p.amount, selected.totals.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {selected.note && (
              <p className="rounded-xl border border-line px-3 py-2 text-sm text-ink-muted">
                {selected.note}
              </p>
            )}
            <p className="flex items-center gap-2 text-xs text-ink-muted">
              <Icon name="receipt" size={14} />
              {t('posHint')}
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
