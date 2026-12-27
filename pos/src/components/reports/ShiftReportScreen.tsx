'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMoney } from '@/lib/useMoney';
import { usePrintBlock } from '@/lib/printer/usePrintBlock';
import { PERMISSIONS, usePermission } from '@/lib/permissions';
import { useShiftReport } from '@/lib/useShiftReport';
import { useAuthMe } from '@/lib/useAuthMe';
import { useBranchStore } from '@/stores/branch';
import { useRestaurantControllerProfile } from '@/api/generated/restaurant/restaurant';

/** Methods in a fixed reading order; anything else the backend returns follows. */
const METHOD_ORDER = ['CASH', 'CARD', 'BANK_TRANSFER', 'OTHER'];

/**
 * Cashier shift report — what the till took today, per payment method, for THIS
 * branch. Read-only and deliberately small: a cashier closing out needs the
 * cash figure to count against the drawer, not an analytics suite.
 *
 * "Print" prints an 80 mm slip (the `.receipt-print` block; see globals.css)
 * with the same figures plus what should be left in the cash drawer.
 */
export function ShiftReportScreen() {
  const t = useTranslations('shiftReport');
  const tMethod = useTranslations('pay.method');
  const tCommon = useTranslations('common');
  const { ref: slipRef, print, printing } = usePrintBlock();
  const router = useRouter();
  const { format } = useMoney();
  const allowed = usePermission(PERMISSIONS.REPORTS_SHIFT_VIEW);
  const { data, isLoading, isError, refetch, isFetching } = useShiftReport();
  const locale = useLocale();
  const { data: me } = useAuthMe();
  const { data: restaurant } = useRestaurantControllerProfile({
    query: { enabled: allowed, staleTime: Infinity },
  });
  const activeBranchId = useBranchStore((s) => s.activeBranchId);
  const branchName = me?.accessibleBranches.find((b) => b.id === activeBranchId)?.name;

  if (!allowed) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-sm">
        <p className="text-lg text-gray-600">{t('noPermission')}</p>
      </div>
    );
  }

  const rows = [...(data?.rows ?? [])].sort((a, b) => {
    const ai = METHOD_ORDER.indexOf(a.method);
    const bi = METHOD_ORDER.indexOf(b.method);
    return (ai < 0 ? METHOD_ORDER.length : ai) - (bi < 0 ? METHOD_ORDER.length : bi);
  });

  const methodLabel = (method: string) =>
    tMethod.has(method) ? tMethod(method) : method;

  // Cash drawer: cash taken minus the day's expenses at this branch. Falls back
  // to the CASH row when the server (an older hub) doesn't send the figures.
  const cashAmount = data?.cashAmount ?? rows.find((r) => r.method === 'CASH')?.amount ?? 0;
  const expensesAmount = data?.expensesAmount ?? 0;
  const cashLeftAmount = data?.cashLeftAmount ?? cashAmount - expensesAmount;
  const canPrint = Boolean(data) && !isLoading && !isError;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">{t('title')}</h1>
          <p className="mt-1 text-base text-gray-500">
            {data ? t('forDay', { date: data.date }) : t('subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="min-h-tap shrink-0 rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 active:scale-95"
        >
          {tCommon('back')}
        </button>
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm sm:mt-6 sm:p-6">
        {isLoading ? (
          <p className="text-lg text-gray-500">{tCommon('loading')}</p>
        ) : isError ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-lg text-red-600">{t('loadError')}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="min-h-tap rounded-xl bg-gray-900 px-6 text-base font-semibold text-white active:scale-95"
            >
              {tCommon('retry')}
            </button>
          </div>
        ) : rows.length === 0 ? (
          <p className="text-lg text-gray-500">{t('empty')}</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100">
              {rows.map((row) => (
                <li key={row.method} className="flex items-baseline justify-between gap-4 py-4">
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold text-gray-900">
                      {methodLabel(row.method)}
                    </span>
                    <span className="block text-sm text-gray-500">
                      {t('paymentCount', { count: row.paymentCount })}
                    </span>
                  </span>
                  <span className="shrink-0 text-xl font-bold tabular-nums text-gray-900">
                    {format(row.amount)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-2 flex items-baseline justify-between gap-4 border-t-2 border-gray-900 pt-4">
              <span className="text-lg font-bold text-gray-900">{t('total')}</span>
              <span className="text-2xl font-bold tabular-nums text-gray-900">
                {format(data?.totalAmount ?? 0)}
              </span>
            </div>
            <p className="mt-3 text-sm text-gray-500">
              {t('orderCount', { count: data?.orderCount ?? 0 })}
            </p>
          </>
        )}
      </div>

      {canPrint ? (
        <div data-testid="shift-cash-drawer" className="mt-4 rounded-2xl bg-white p-4 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold text-gray-900">{t('cashDrawer')}</h2>
          <dl className="mt-2 space-y-1 text-base">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-gray-600">{t('cashTaken')}</dt>
              <dd className="font-semibold tabular-nums text-gray-900">{format(cashAmount)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-gray-600">{t('expenses')}</dt>
              <dd className="font-semibold tabular-nums text-gray-900">− {format(expensesAmount)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t-2 border-gray-900 pt-2">
              <dt className="text-lg font-bold text-gray-900">{t('cashLeft')}</dt>
              <dd
                className={`text-2xl font-bold tabular-nums ${cashLeftAmount < 0 ? 'text-red-600' : 'text-gray-900'}`}
              >
                {format(cashLeftAmount)}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="min-h-tap rounded-xl border border-gray-300 bg-white px-5 text-base font-semibold text-gray-700 active:scale-95 disabled:opacity-50"
        >
          {isFetching ? tCommon('loading') : t('refresh')}
        </button>
        <button
          type="button"
          data-testid="shift-print"
          onClick={() => void print()}
          disabled={!canPrint || printing}
          className="min-h-tap rounded-xl bg-gray-900 px-6 text-base font-bold text-white active:scale-95 disabled:opacity-50"
        >
          {t('print')}
        </button>
        <p className="text-sm text-gray-400">{t('basisNote')}</p>
      </div>

      {/* Print-only slip (80 mm). Hidden on screen; globals.css shows only this when printing. */}
      {canPrint ? (
        <div
          ref={slipRef}
          className="receipt-print hidden font-mono text-sm text-black print:block"
        >
          <div className="text-center">
            {restaurant?.name ? <p className="text-base font-bold">{restaurant.name}</p> : null}
            {branchName ? <p>{branchName}</p> : null}
            <p className="mt-1 text-base font-bold uppercase">{t('title')}</p>
            <p>{data?.date}</p>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          {rows.length === 0 ? (
            <p className="text-center">{t('empty')}</p>
          ) : (
            rows.map((row) => (
              <div key={row.method} className="flex justify-between gap-2">
                <span>
                  {methodLabel(row.method)} ({row.paymentCount})
                </span>
                <span>{format(row.amount)}</span>
              </div>
            ))
          )}
          <div className="mt-1 flex justify-between gap-2 border-t border-black pt-1 text-base font-bold">
            <span>{t('total')}</span>
            <span>{format(data?.totalAmount ?? 0)}</span>
          </div>
          <p className="mt-1">{t('orderCount', { count: data?.orderCount ?? 0 })}</p>

          <div className="my-2 border-t border-dashed border-black" />

          <p className="font-bold uppercase">{t('cashDrawer')}</p>
          <div className="flex justify-between gap-2">
            <span>{t('cashTaken')}</span>
            <span>{format(cashAmount)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>{t('expenses')}</span>
            <span>− {format(expensesAmount)}</span>
          </div>
          <div className="mt-1 flex justify-between gap-2 border-t border-black pt-1 text-base font-bold">
            <span>{t('cashLeft')}</span>
            <span>{format(cashLeftAmount)}</span>
          </div>

          <div className="my-2 border-t border-dashed border-black" />

          <p>
            {t('printedAt', { time: new Date().toLocaleString(locale) })}
          </p>
          {me?.user.fullName ? <p>{t('printedBy', { name: me.user.fullName })}</p> : null}
          <p className="mt-6">{t('signature')}: ____________________</p>
        </div>
      ) : null}
    </div>
  );
}
