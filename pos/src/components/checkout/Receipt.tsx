'use client';

import { useEffect, useMemo, useRef } from 'react';
import { createTranslator, useTranslations } from 'next-intl';
import { useOrdersControllerReceipt } from '@/api/generated/orders/orders';
import { formatMoney } from '@/lib/money';
import { useMoney } from '@/lib/useMoney';
import hy from '../../../messages/hy.json';
import { usePrintBlock } from '@/lib/printer/usePrintBlock';

/**
 * The printed receipt is ALWAYS in Armenian — labels, dates and amounts —
 * whatever language the cashier's POS is set to. Only the on-screen buttons
 * follow the POS language.
 */
const RECEIPT_LOCALE = 'hy';
const RECEIPT_DATE_LOCALE = 'hy-AM';
const RECEIPT_MESSAGES = { receipt: hy.receipt, pay: { method: hy.pay.method } };

interface ReceiptProps {
  orderId: string;
  onDone: () => void;
}

/**
 * Printable receipt overlay. Renders GET /orders/:id/receipt. NO tax line.
 * "Print" goes straight to the till's receipt printer when direct printing is
 * set up (PRINT-1), and — if "print automatically" is on — so does the receipt
 * the moment it appears. Otherwise it uses window.print(); print-only CSS (see
 * globals.css) shows only the `.receipt-print` block and hides on-screen chrome
 * (`.no-print`).
 */
export function Receipt({ orderId, onDone }: ReceiptProps) {
  // `tUi` = the POS language (buttons); `t` / `tMethod` = the receipt itself.
  const tUi = useTranslations('receipt');
  const tc = useTranslations('common');
  const t = useMemo(
    () =>
      createTranslator({
        locale: RECEIPT_LOCALE,
        messages: RECEIPT_MESSAGES,
        namespace: 'receipt',
      }),
    [],
  );
  const tMethod = useMemo(
    () =>
      createTranslator({
        locale: RECEIPT_LOCALE,
        messages: RECEIPT_MESSAGES,
        namespace: 'pay.method',
      }),
    [],
  );
  const { currency, showDecimals } = useMoney();
  const format = (minor: number) => formatMoney(minor, currency, RECEIPT_LOCALE, showDecimals);

  const { data: receipt, isLoading } = useOrdersControllerReceipt(orderId, {
    query: { enabled: Boolean(orderId) },
  });

  const { ref: slipRef, print, printing, printer } = usePrintBlock();
  const hasCash = Boolean(receipt?.payments.some((p) => p.method === 'CASH'));
  // The drawer opens with the FIRST print of this receipt only, never on reprints.
  const drawerKicked = useRef(false);
  const autoPrinted = useRef(false);

  function printReceipt(auto: boolean) {
    const drawer = hasCash && !drawerKicked.current;
    drawerKicked.current = true;
    // An automatic print never pops the browser dialog on its own.
    void print({ drawer, fallbackToDialog: !auto });
  }

  const autoPrint = printer.config.autoPrint && printer.ready;
  useEffect(() => {
    if (!receipt || !autoPrint || autoPrinted.current) return;
    autoPrinted.current = true;
    printReceipt(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per receipt
  }, [receipt, autoPrint]);

  function fmtDate(value?: string | null) {
    if (!value) return '';
    try {
      return new Date(value).toLocaleString(RECEIPT_DATE_LOCALE);
    } catch {
      return value;
    }
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col rounded-2xl bg-white shadow-xl">
        {isLoading || !receipt ? (
          <div className="p-8 text-center text-lg text-gray-500">{tc('loading')}</div>
        ) : (
          <>
            <div
              ref={slipRef}
              className="receipt-print overflow-y-auto p-6 font-mono text-sm leading-snug text-gray-900"
            >
              <div className="text-center">
                <p className="text-base font-bold uppercase [overflow-wrap:anywhere]">
                  {receipt.restaurantName}
                </p>
                {receipt.address ? <p>{receipt.address}</p> : null}
                {receipt.phone ? <p>{receipt.phone}</p> : null}
              </div>

              <div className="my-1.5 border-t border-dashed border-gray-400" />

              <div className="space-y-0.5">
                <Line label={t('orderNumber')} value={`#${receipt.orderNumber}`} />
                {receipt.tableName ? <Line label={t('table')} value={receipt.tableName} /> : null}
                {receipt.servedByName ? (
                  <Line label={t('servedBy')} value={receipt.servedByName} />
                ) : null}
                <Line label={t('opened')} value={fmtDate(receipt.createdAt)} />
                {receipt.closedAt ? (
                  <Line label={t('closed')} value={fmtDate(receipt.closedAt)} />
                ) : null}
              </div>

              <div className="my-1.5 border-t border-dashed border-gray-400" />

              {/* Every line shows the item, quantity × unit price and the line total. */}
              <div className="flex justify-between gap-2 text-xs font-bold uppercase">
                <span>{t('item')}</span>
                <span className="shrink-0">{t('amount')}</span>
              </div>
              <div className="mt-1 space-y-1.5">
                {receipt.items.map((item, i) => (
                  <div key={i}>
                    <p className="font-semibold [overflow-wrap:anywhere]">{item.name}</p>
                    {item.modifiers.map((m, j) => (
                      <div key={j} className="pl-3 text-xs [overflow-wrap:anywhere]">
                        + {m.name}
                        {m.priceDelta ? ` (${format(m.priceDelta)})` : ''}
                      </div>
                    ))}
                    <div className="flex justify-between gap-2 pl-3">
                      <span>
                        {item.qty} × {format(item.unitPrice)}
                      </span>
                      <span className="shrink-0 font-semibold">{format(item.lineTotal)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="my-1.5 border-t border-dashed border-gray-400" />

              <Line
                label={t('itemsCount')}
                value={String(receipt.items.reduce((n, item) => n + item.qty, 0))}
              />

              <div className="my-1.5 border-t border-dashed border-gray-400" />

              <div className="space-y-0.5">
                <Line label={t('subtotal')} value={format(receipt.subtotalAmount)} />
                {receipt.discountAmount > 0 ? (
                  <Line label={t('discount')} value={`− ${format(receipt.discountAmount)}`} />
                ) : null}
                {receipt.serviceFeeAmount > 0 ? (
                  <Line label={t('serviceFee')} value={format(receipt.serviceFeeAmount)} />
                ) : null}
                <div className="flex justify-between border-t border-gray-300 pt-1 text-base font-bold">
                  <span>{t('total')}</span>
                  <span>{format(receipt.totalAmount)}</span>
                </div>
              </div>

              {receipt.payments.length > 0 ? (
                <>
                  <div className="my-1.5 border-t border-dashed border-gray-400" />
                  <div className="space-y-0.5">
                    {receipt.payments.map((p, i) => (
                      <div key={i}>
                        <Line label={tMethod(p.method)} value={format(p.amount)} />
                        {p.method === 'CASH' && p.tenderedAmount != null ? (
                          <>
                            <Line label={t('cashReceived')} value={format(p.tenderedAmount)} />
                            <Line label={t('change')} value={format(p.changeAmount)} />
                          </>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}

              {receipt.footer ? (
                <>
                  <div className="my-1.5 border-t border-dashed border-gray-400" />
                  <p className="whitespace-pre-line text-center text-xs text-gray-600">
                    {receipt.footer}
                  </p>
                </>
              ) : null}
            </div>

            <div className="no-print flex gap-3 border-t border-gray-200 p-4">
              <button
                type="button"
                onClick={onDone}
                className="h-14 flex-1 select-none rounded-xl border border-gray-300 text-lg font-semibold text-gray-700 active:scale-[0.98]"
              >
                {tUi('done')}
              </button>
              <button
                type="button"
                onClick={() => printReceipt(false)}
                disabled={printing}
                className="h-14 flex-1 select-none rounded-xl bg-gray-900 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-50"
              >
                {tUi('print')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="text-right [overflow-wrap:anywhere]">{value}</span>
    </div>
  );
}
