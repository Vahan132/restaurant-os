'use client';

import { useTranslations } from 'next-intl';

import { StatCard } from '@/components/dashboard/stat-card';
import { formatMoney } from '@/lib/money';
import { addDays } from '@/lib/reports/date-range';
import { useSummary } from '@/lib/reports/use-reports-data';

/** Days in an inclusive YYYY-MM-DD range. */
function spanDays(from: string, to: string): number {
  const ms = new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime();
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

const pct = (now?: number, before?: number): number | null =>
  now == null || !before ? null : Math.round((now / before - 1) * 100);

/**
 * Overview figures. REPORTS-UI-2: each money/count figure is compared with the
 * period of the same length just before, and the revenue change is the title.
 */
export function SummaryCards({
  from,
  to,
  currency,
}: {
  from: string;
  to: string;
  currency: string;
}) {
  const t = useTranslations('reports.summary');
  const days = spanDays(from, to);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));
  const { summary, isLoading } = useSummary(from, to);
  const { summary: prev } = useSummary(prevFrom, prevTo);
  const m = (v?: number) => (v != null ? formatMoney(v, currency) : '—');

  const delta = (now?: number, before?: number, inverse = false) => {
    const p = pct(now, before);
    if (p === null) return {};
    const good = inverse ? p <= 0 : p >= 0;
    return {
      delta: t('vsPrevious', { pct: `${p > 0 ? '+' : ''}${p}` }),
      deltaTone: (p === 0 ? 'neutral' : good ? 'up' : 'down') as 'up' | 'down' | 'neutral',
    };
  };

  const revPct = pct(summary?.totalRevenueAmount, prev?.totalRevenueAmount);

  return (
    <div className="space-y-3">
      {!isLoading && summary && (
        <h2 className="font-display text-xl font-extrabold text-ink sm:text-2xl">
          {revPct === null
            ? t('headlineNoCompare', { amount: m(summary.totalRevenueAmount), days })
            : revPct >= 0
              ? t('headlineUp', { pct: revPct, days })
              : t('headlineDown', { pct: -revPct, days })}
        </h2>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label={t('totalRevenue')}
          value={m(summary?.totalRevenueAmount)}
          loading={isLoading}
          {...delta(summary?.totalRevenueAmount, prev?.totalRevenueAmount)}
        />
        <StatCard
          label={t('closedOrders')}
          value={summary?.closedOrderCount ?? 0}
          loading={isLoading}
          {...delta(summary?.closedOrderCount, prev?.closedOrderCount)}
        />
        <StatCard
          label={t('avgOrderValue')}
          value={m(summary?.averageOrderValueAmount)}
          loading={isLoading}
          {...delta(summary?.averageOrderValueAmount, prev?.averageOrderValueAmount)}
        />
        <StatCard
          label={t('totalDiscounts')}
          value={m(summary?.totalDiscountAmount)}
          loading={isLoading}
          {...delta(summary?.totalDiscountAmount, prev?.totalDiscountAmount, true)}
        />
        <StatCard
          label={t('cancelledCount')}
          value={summary?.cancelledOrderCount ?? 0}
          loading={isLoading}
          {...delta(summary?.cancelledOrderCount, prev?.cancelledOrderCount, true)}
        />
        <StatCard
          label={t('cancelledValue')}
          value={m(summary?.cancelledOrderValueAmount)}
          loading={isLoading}
          {...delta(summary?.cancelledOrderValueAmount, prev?.cancelledOrderValueAmount, true)}
        />
      </div>
    </div>
  );
}
