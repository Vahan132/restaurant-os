'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import {
  StockControllerStockKind,
  type StockControllerStockParams,
  type StockRowResponse,
} from '@/api/generated/model';
import Link from 'next/link';

import { useLowStockAlertsControllerList } from '@/api/generated/inventory-alerts/inventory-alerts';
import {
  LowStockAlertsControllerListStatus,
  type LowStockAlertResponse,
} from '@/api/generated/model';
import { Icon } from '@/components/ui/icons';
import { Toggle } from '@/components/ui/toggle';
import { inputClass } from '@/components/ui/form';
import { KindBadge, Pagination, formatDate } from '@/components/inventory/shared';
import { StockDetailDrawer } from '@/components/inventory/stock-detail-drawer';
import { itemDisplayName } from '@/lib/inventory/display-name';
import { useCategoriesList, usePaginatedStock } from '@/lib/inventory/use-inventory-data';
import { formatBaseQty } from '@/lib/inventory/units';
import { formatMoney } from '@/lib/money';
import { normalizeList } from '@/lib/normalize-list';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';

const PAGE_SIZE = 20;

export function StockManager() {
  const t = useTranslations('inventory');
  const locale = useLocale();
  const { data: restaurant } = useRestaurant();
  const currency = restaurant?.currency ?? 'USD';

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [kind, setKind] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [expiringBefore, setExpiringBefore] = useState('');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<StockRowResponse | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);
  useEffect(() => setPage(1), [debounced, categoryId, kind, lowStock, expiringBefore]);

  const { categories } = useCategoriesList();
  const categoryName = useMemo(() => {
    const m = new Map(categories.map((c) => [c.id, c.name]));
    return (id: string | null) => (id ? (m.get(id) ?? '') : '');
  }, [categories]);

  const params = useMemo<StockControllerStockParams>(
    () => ({
      page,
      limit: PAGE_SIZE,
      search: debounced || undefined,
      categoryId: categoryId || undefined,
      kind: (kind as StockControllerStockParams['kind']) || undefined,
      lowStock: lowStock ? 'true' : undefined,
      expiringBefore: expiringBefore || undefined,
    }),
    [page, debounced, categoryId, kind, lowStock, expiringBefore],
  );

  const { rows, pagination, isLoading, isFetching, isError } = usePaginatedStock(params);
  // INV-UI-2: the page's headline figures come from the open low-stock alerts.
  const alertsQ = useLowStockAlertsControllerList(
    { status: LowStockAlertsControllerListStatus.OPEN, limit: 100 },
    { query: { refetchInterval: 60_000, meta: { suppressErrorToast: true } } },
  );
  const alerts = normalizeList<LowStockAlertResponse>(alertsQ.data).items;
  const outCount = alerts.filter((a) => a.onHandBase <= 0).length;
  const hasNext = pagination?.hasNext ?? rows.length === PAGE_SIZE;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold text-ink">{t('stockTitle')}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">{t('stockSubtitle')}</p>
        </div>
        <Link
          href="/inventory/goods-receipts"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          <Icon name="truck" size={15} />
          {t('receiveGoods')}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-line bg-white p-4">
          <p className="text-xs font-semibold text-ink-muted">{t('kpiOut')}</p>
          <p
            className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${outCount ? 'text-red-700' : 'text-ink'}`}
          >
            {alertsQ.isLoading ? '—' : outCount}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLowStock((v) => !v)}
          aria-pressed={lowStock}
          className={`rounded-xl border p-4 text-left transition ${lowStock ? 'border-amber-400 bg-amber-50' : 'border-line bg-white hover:border-amber-300'}`}
        >
          <p className="text-xs font-semibold text-ink-muted">{t('kpiBelow')}</p>
          <p
            className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${alerts.length - outCount ? 'text-amber-700' : 'text-ink'}`}
          >
            {alertsQ.isLoading ? '—' : alerts.length - outCount}
          </p>
          <p className="text-xs text-ink-muted">
            {lowStock ? t('kpiShowingLow') : t('kpiTapToShow')}
          </p>
        </button>
        <div className="col-span-2 rounded-xl border border-line bg-white p-4 lg:col-span-1">
          <p className="text-xs font-semibold text-ink-muted">{t('kpiFirstOut')}</p>
          <p className="mt-1 truncate font-display text-lg font-bold text-ink">
            {alerts.length
              ? alerts
                  .slice()
                  .sort(
                    (a, b) =>
                      a.onHandBase / (a.thresholdBase || 1) - b.onHandBase / (b.thresholdBase || 1),
                  )
                  .slice(0, 3)
                  .map((a) => itemDisplayName(a, locale))
                  .join(', ')
              : '—'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-2.5">
        <input
          className={`${inputClass} max-w-xs`}
          placeholder={t('stockSearch')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={`${inputClass} !w-auto`}
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">{t('allCategories')}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className={`${inputClass} !w-auto`}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">{t('allKinds')}</option>
          <option value={StockControllerStockKind.RAW}>{t('kindRaw')}</option>
          <option value={StockControllerStockKind.PROCESSED}>{t('kindProcessed')}</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <span>{t('filterExpiringBefore')}</span>
          <input
            type="date"
            className={`${inputClass} !w-auto`}
            value={expiringBefore}
            onChange={(e) => setExpiringBefore(e.target.value)}
          />
        </label>
        <div className="w-44">
          <Toggle label={t('filterLowStock')} checked={lowStock} onChange={setLowStock} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-md bg-gray-100" />
            ))}
          </div>
        ) : isError ? (
          <p className="py-10 text-center text-sm text-gray-500">{t('loadError')}</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">{t('noStock')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas text-left text-xs text-ink-muted">
                  <th className="px-4 py-2.5 font-semibold">{t('colItem')}</th>
                  <th className="px-4 py-2.5 font-semibold">{t('colKind')}</th>
                  <th className="px-4 py-2.5 text-right font-semibold">{t('colOnHand')}</th>
                  <th className="w-[22%] px-4 py-2.5 font-semibold">{t('colAgainstMin')}</th>
                  <th className="px-4 py-2.5 font-semibold">{t('colStatus')}</th>
                  <th className="px-4 py-2.5 text-right font-semibold">{t('colValuation')}</th>
                  <th className="px-4 py-2.5 font-semibold">{t('colExpiry')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const qty = formatBaseQty(row.onHandBase, row.baseUnit, []);
                  const min = row.lowStockThresholdBase;
                  const ratio = min && min > 0 ? row.onHandBase / min : null;
                  const state =
                    row.onHandBase <= 0 ? 'out' : row.lowStock ? 'low' : min ? 'fine' : 'noMin';
                  const barColor =
                    state === 'out'
                      ? 'bg-red-600'
                      : state === 'low'
                        ? 'bg-amber-500'
                        : 'bg-green-600';
                  return (
                    <tr
                      key={row.itemId}
                      className="cursor-pointer border-b border-line last:border-b-0 hover:bg-canvas"
                      onClick={() => setSelected(row)}
                    >
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink">
                            {itemDisplayName(row, locale)}
                          </span>
                        </div>
                        {categoryName(row.categoryId) && (
                          <span className="text-xs text-ink-muted">
                            {categoryName(row.categoryId)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <KindBadge kind={row.kind} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums text-ink">
                        <span>{qty.base}</span>
                        {qty.alt && <span className="ml-1 text-ink-faint">({qty.alt})</span>}
                      </td>
                      <td className="px-4 py-2">
                        {ratio === null ? (
                          <span className="text-xs text-ink-faint">{t('noMinimum')}</span>
                        ) : (
                          <>
                            <span className="block h-2 rounded-full bg-canvas">
                              <span
                                className={`block h-2 rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, Math.max(0, ratio) * 100)}%` }}
                              />
                            </span>
                            <span className="text-xs text-ink-muted">
                              {t('minimumIs', {
                                qty: formatBaseQty(min ?? 0, row.baseUnit, []).base,
                              })}
                            </span>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                            state === 'out'
                              ? 'bg-red-100 text-red-800'
                              : state === 'low'
                                ? 'bg-amber-100 text-amber-800'
                                : state === 'fine'
                                  ? 'bg-green-100 text-green-800'
                                  : 'bg-canvas text-ink-muted'
                          }`}
                        >
                          {t(`stockState.${state}`)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums text-ink">
                        {formatMoney(row.valuation_amount, currency)}
                      </td>
                      <td className="px-4 py-2 text-ink-muted">{formatDate(row.earliestExpiry)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Pagination
        page={page}
        onPrev={() => setPage((p) => Math.max(1, p - 1))}
        onNext={() => setPage((p) => p + 1)}
        hasNext={hasNext}
        isFetching={isFetching}
      />

      {selected && (
        <StockDetailDrawer
          itemId={selected.itemId}
          itemName={itemDisplayName(selected, locale)}
          baseUnit={selected.baseUnit}
          alternateUnits={[]}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
