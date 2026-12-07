'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, type CSSProperties } from 'react';

import {
  useReportsControllerGetDashboard,
  useReportsControllerGetTimeSeries,
} from '@/api/generated/reports/reports';
import {
  ReportsControllerGetTimeSeriesGroupBy,
  type TimeSeriesBucketResponse,
} from '@/api/generated/model';
import { HourlyChart, type HourPoint } from '@/components/dashboard/hourly-chart';
import { PinnedPages } from '@/components/dashboard/pinned-pages';
import { useNavSections } from '@/components/shell/nav-sections';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icons';
import { usePermission } from '@/lib/auth/use-permission';
import { useAttention, type AttentionItem } from '@/lib/dashboard/use-attention';
import { useDashboardLive } from '@/lib/dashboard/use-dashboard-live';
import { addDays } from '@/lib/reports/date-range';
import { formatMoney, formatMoneyCompact } from '@/lib/money';
import { normalizeList } from '@/lib/normalize-list';
import { PERMISSIONS } from '@/lib/permissions';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import { todayInTz } from '@/lib/tz';
import { useActiveBranchStore } from '@/stores/active-branch';
import { useAuthStore } from '@/stores/auth';
import { useBranchContext } from '@/lib/branch/use-branch-context';

const orderTone = (status: string): 'green' | 'gray' | 'red' | 'amber' | 'blue' => {
  const s = status.toUpperCase();
  if (s.includes('CANCEL')) return 'red';
  if (s.includes('CLOSED') || s.includes('PAID') || s.includes('COMPLETED')) return 'green';
  if (s.includes('OPEN')) return 'amber';
  return 'blue';
};

/** Hour of day (0-23) now, in the restaurant's time zone. */
function hourInTz(timeZone: string): number {
  const h = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  return Number(h) % 24;
}

function byHour(buckets: TimeSeriesBucketResponse[]): Map<number, TimeSeriesBucketResponse> {
  const m = new Map<number, TimeSeriesBucketResponse>();
  for (const b of buckets) {
    const h = Number(b.bucket.slice(11, 13));
    if (!Number.isNaN(h)) m.set(h, b);
  }
  return m;
}

const TONE_BORDER: Record<AttentionItem['tone'], string> = {
  bad: 'border-l-red-500',
  warn: 'border-l-amber-500',
  info: 'border-l-blue-500',
};

/**
 * HOME-2 — Home: today's service against the same weekday last week, what
 * needs a person now, shortcuts, and today's best sellers.
 */
export function DashboardView() {
  const t = useTranslations('home');
  const locale = useLocale();
  const td = useTranslations('dashboard');
  const canView = usePermission(PERMISSIONS.DASHBOARD_VIEW);
  const canReports = usePermission(PERMISSIONS.REPORTS_VIEW);
  const { data: restaurant } = useRestaurant();
  const currency = restaurant?.currency ?? 'USD';
  const tz = restaurant?.timezone ?? 'UTC';
  const branchId = useActiveBranchStore((s) => s.activeBranchId) ?? undefined;
  const { activeBranch } = useBranchContext();
  const user = useAuthStore((s) => s.user);
  const sections = useNavSections();
  const attention = useAttention();

  const { data, isLoading } = useReportsControllerGetDashboard({ query: { enabled: canView } });
  useDashboardLive();

  const today = todayInTz(tz);
  const lastWeek = addDays(today, -7);
  const seriesOpts = { query: { enabled: canReports && !!restaurant, refetchInterval: 60_000 } };
  const todayQ = useReportsControllerGetTimeSeries(
    { from: today, to: today, groupBy: ReportsControllerGetTimeSeriesGroupBy.hour, branchId },
    seriesOpts,
  );
  const lastQ = useReportsControllerGetTimeSeries(
    { from: lastWeek, to: lastWeek, groupBy: ReportsControllerGetTimeSeriesGroupBy.hour, branchId },
    seriesOpts,
  );

  const nowHour = restaurant ? hourInTz(tz) : null;
  const chart = useMemo(() => {
    const a = byHour(normalizeList<TimeSeriesBucketResponse>(todayQ.data).items);
    const b = byHour(normalizeList<TimeSeriesBucketResponse>(lastQ.data).items);
    const hours = [...a.keys(), ...b.keys(), ...(nowHour === null ? [] : [nowHour])];
    if (!hours.length) return null;
    const first = Math.min(...hours);
    const last = Math.max(...hours);
    const points: HourPoint[] = [];
    let todaySoFar = 0;
    let lastSoFar = 0;
    let checks = 0;
    for (let h = first; h <= last; h++) {
      const isFuture = nowHour !== null && h > nowHour;
      const tv = a.get(h)?.revenueAmount ?? 0;
      const lv = b.get(h)?.revenueAmount ?? 0;
      points.push({ hour: h, today: isFuture ? null : tv, lastWeek: lv });
      if (!isFuture) {
        todaySoFar += tv;
        lastSoFar += lv;
        checks += a.get(h)?.orderCount ?? 0;
      }
    }
    return { points, todaySoFar, lastSoFar, checks };
  }, [todayQ.data, lastQ.data, nowHour]);

  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${lastWeek}T12:00:00Z`),
  );
  const change =
    chart && chart.lastSoFar > 0
      ? Math.round((chart.todaySoFar / chart.lastSoFar - 1) * 100)
      : null;
  const revenue = data?.todaysRevenueAmount ?? chart?.todaySoFar ?? 0;
  const checks = chart?.checks ?? data?.ordersToday ?? 0;
  const firstName = user?.fullName?.split(' ')[0] ?? '';

  const title =
    change === null
      ? t('titleToday')
      : change === 0
        ? t('titleLevel', { weekday })
        : change > 0
          ? t('titleAhead', { pct: change, weekday })
          : t('titleBehind', { pct: -change, weekday });

  // Quick actions: only pages this user can open (and that run here).
  const pages = sections.flatMap((s) =>
    s.groups.flatMap((g) => g.pages.map((p) => ({ ...p, color: s.color }))),
  );
  const quick = (['menuItems', 'invReceipts', 'reservations', 'invDaily'] as const)
    .map((id) => pages.find((p) => p.id === id && !p.needsCloud))
    .filter((p): p is (typeof pages)[number] => !!p);
  const quickLabel: Record<string, string> = {
    menuItems: t('quick.stopDish'),
    invReceipts: t('quick.receive'),
    reservations: t('quick.booking'),
    invDaily: t('quick.closeDay'),
  };

  const greeting = (() => {
    const h = nowHour ?? new Date().getHours();
    return h < 12 ? t('morning') : h < 18 ? t('afternoon') : t('evening');
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-muted">
            {greeting}
            {firstName ? `, ${firstName}` : ''}
          </p>
          <h1 className="mt-0.5 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">
            {canView ? title : td('title')}
          </h1>
        </div>
      </div>

      {canView && (
        <section
          aria-label={t('liveLabel')}
          className="grid overflow-hidden rounded-2xl border border-line bg-white md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"
        >
          <div className="grid content-start gap-5 border-b border-line p-5 md:border-b-0 md:border-r">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
                <span className="h-2 w-2 animate-pulse rounded-full bg-green-600" aria-hidden />
                {t('revenueSoFar', { branch: activeBranch?.name ?? '' })}
              </p>
              {isLoading ? (
                <div className="mt-2 h-12 w-56 animate-pulse rounded bg-canvas" />
              ) : (
                <p className="mt-1 whitespace-nowrap font-display text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
                  {formatMoney(revenue, currency)}
                </p>
              )}
              {change !== null && chart && (
                <p className="mt-1 text-sm text-ink-muted">
                  <span
                    className={`font-semibold ${change >= 0 ? 'text-green-700' : 'text-red-700'}`}
                  >
                    {change >= 0 ? '+' : ''}
                    {change}%
                  </span>{' '}
                  {t('against', { amount: formatMoney(chart.lastSoFar, currency), weekday })}
                </p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3">
              {[
                [t('checks'), String(checks)],
                [t('avgCheck'), checks ? formatMoney(Math.round(revenue / checks), currency) : '—'],
                [td('openOrders'), String(data?.openOrders ?? 0)],
                [td('occupiedTables'), String(data?.occupiedTables ?? 0)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-semibold text-ink-muted">{k}</dt>
                  <dd className="font-display text-xl font-bold tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="flex min-h-[260px] flex-col p-4">
            <div className="mb-1 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-ink-muted">{t('byHour')}</span>
              <span className="ml-auto flex items-center gap-1.5 text-ink-muted">
                <i className="h-2.5 w-2.5 rounded-sm bg-brand" />
                {t('today')}
              </span>
              <span className="flex items-center gap-1.5 text-ink-muted">
                <i className="h-2.5 w-2.5 rounded-sm bg-line-strong" />
                {t('lastWeekday', { weekday })}
              </span>
            </div>
            {!canReports ? (
              <p className="m-auto max-w-xs text-center text-sm text-ink-muted">
                {t('chartNeedsReports')}
              </p>
            ) : chart ? (
              <HourlyChart
                points={chart.points}
                nowHour={nowHour}
                format={(v) => formatMoneyCompact(v, currency)}
                nowLabel={t('now', {
                  amount: formatMoneyCompact(
                    chart.points.find((p) => p.hour === nowHour)?.today ?? 0,
                    currency,
                  ),
                })}
                ariaLabel={t('chartLabel', { weekday })}
              />
            ) : (
              <div className="m-auto h-40 w-full animate-pulse rounded-lg bg-canvas" />
            )}
          </div>
        </section>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="space-y-2.5">
            <h2 className="flex items-baseline gap-2 text-base font-bold text-ink">
              {t('needsAttention')}
              <span className="text-ink-faint">{attention.items.length}</span>
            </h2>
            {attention.loading && attention.items.length === 0 ? (
              <div className="h-16 animate-pulse rounded-xl bg-white" />
            ) : attention.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line-strong px-4 py-4 text-sm text-ink-muted">
                {t('allClear', { branch: activeBranch?.name ?? '' })}
              </p>
            ) : (
              <ul className="space-y-2">
                {attention.items.map((a) => (
                  <li key={a.id}>
                    <Link
                      href={a.href}
                      className={`group flex items-center gap-3 rounded-xl border border-l-4 border-line bg-white px-3.5 py-3 transition hover:shadow-pop ${TONE_BORDER[a.tone]}`}
                    >
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
                        style={{
                          color: a.color,
                          background: `color-mix(in srgb, ${a.color} 13%, white)`,
                        }}
                      >
                        <Icon name={a.icon} size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ink">{a.title}</span>
                        <span className="block truncate text-sm text-ink-muted">{a.detail}</span>
                      </span>
                      <Icon
                        name="chevronRight"
                        className="text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-ink"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canView && (
            <section className="rounded-2xl border border-line bg-white p-5">
              <h2 className="mb-3 text-base font-bold text-ink">{td('recentOrders')}</h2>
              {!data || data.recentOrders.length === 0 ? (
                <p className="text-sm text-ink-muted">{td('noRecentOrders')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-ink-muted">
                        <th className="py-1 font-semibold">{td('order')}</th>
                        <th className="py-1 font-semibold">{td('table')}</th>
                        <th className="py-1 text-right font-semibold">{td('total')}</th>
                        <th className="py-1 pl-3 font-semibold">{td('status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentOrders.map((o) => (
                        <tr key={o.orderId} className="border-t border-line">
                          <td className="py-2 font-mono font-semibold text-ink">
                            #{o.orderNumber}
                          </td>
                          <td className="py-2 text-ink-muted">{o.tableName ?? '—'}</td>
                          <td className="py-2 text-right tabular-nums text-ink">
                            {formatMoney(o.totalAmount, currency)}
                          </td>
                          <td className="py-2 pl-3">
                            <Badge tone={orderTone(o.status)}>{o.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>

        <div className="space-y-6">
          {quick.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-ink">{t('quickActions')}</h2>
              <div className="grid grid-cols-2 gap-2">
                {quick.map((p) => (
                  <Link
                    key={p.id}
                    href={p.href}
                    style={{ '--c': p.color } as CSSProperties}
                    className="flex min-h-[52px] items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink transition hover:border-[var(--c)]"
                  >
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                      style={{
                        color: p.color,
                        background: `color-mix(in srgb, ${p.color} 13%, white)`,
                      }}
                    >
                      <Icon name={p.icon} size={15} />
                    </span>
                    {quickLabel[p.id]}
                  </Link>
                ))}
              </div>
            </section>
          )}

          <PinnedPages />

          {canView && (
            <section className="rounded-2xl border border-line bg-white p-5">
              <h2 className="mb-2 text-base font-bold text-ink">{td('topItems')}</h2>
              {!data || data.topItemsToday.length === 0 ? (
                <p className="text-sm text-ink-muted">{td('noTopItems')}</p>
              ) : (
                <ul className="space-y-2">
                  {data.topItemsToday.map((item) => {
                    const max = Math.max(...data.topItemsToday.map((i) => i.quantity), 1);
                    return (
                      <li
                        key={item.menuItemId}
                        className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_auto] items-center gap-3 text-sm"
                      >
                        <span className="truncate text-ink">{item.name}</span>
                        <span className="h-2 rounded-full bg-canvas">
                          <span
                            className="block h-2 rounded-full bg-brand"
                            style={{ width: `${(item.quantity / max) * 100}%` }}
                          />
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
                          × {item.quantity}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
