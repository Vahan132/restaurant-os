'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ApplyDiscountDtoType, OrderResponse } from '@/api/generated/model';
import { useMoney } from '@/lib/useMoney';

interface DiscountSheetProps {
  order: OrderResponse;
  busy?: boolean;
  onApply: (args: { type: ApplyDiscountDtoType; value: number }) => void;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * Discount sheet. PERCENT entered as % → sent as basis points; FIXED entered in
 * major currency units → sent as minor units. Previews the computed discount and
 * new total (backend recomputes authoritatively on apply).
 */
export function DiscountSheet({ order, busy, onApply, onRemove, onClose }: DiscountSheetProps) {
  const t = useTranslations('actions');
  const tc = useTranslations('common');
  const { format, toMinor, fromMinor } = useMoney();

  // The discount already on the order: shown at the top and pre-filled, so the
  // cashier sees what is applied before changing or removing it.
  const hasDiscount = Boolean(order.discountType) && order.discountValue != null;
  const currentType: ApplyDiscountDtoType = order.discountType === 'FIXED' ? 'FIXED' : 'PERCENT';
  const currentValue = order.discountValue ?? 0;
  // PERCENT is stored as basis points, FIXED as minor units.
  const currentInput = hasDiscount
    ? String(currentType === 'PERCENT' ? currentValue / 100 : fromMinor(currentValue))
    : '';

  const [type, setType] = useState<ApplyDiscountDtoType>(hasDiscount ? currentType : 'PERCENT');
  const [valueStr, setValueStr] = useState(currentInput);

  const subtotal = order.totals.subtotalAmount;
  const serviceFee = order.totals.serviceFeeAmount;
  const num = Number(valueStr);
  const validNumber = Number.isFinite(num) && num > 0;

  let sendValue = 0;
  let previewDiscount = 0;
  let valid = false;
  if (type === 'PERCENT') {
    valid = validNumber && num <= 100;
    sendValue = Math.round(num * 100); // % → bps
    previewDiscount = Math.round((subtotal * num) / 100);
  } else {
    const minor = toMinor(num);
    valid = validNumber && minor > 0;
    sendValue = minor;
    previewDiscount = Math.min(minor, subtotal);
  }
  const newTotal = Math.max(0, subtotal - previewDiscount) + serviceFee;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl font-bold text-gray-900">{t('discount')}</h2>
          <button
            type="button"
            data-testid="discount-close"
            onClick={onClose}
            aria-label={tc('close')}
            className="flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-xl border border-gray-300 text-xl font-bold text-gray-600 active:scale-95"
          >
            ✕
          </button>
        </div>

        <div
          data-testid="discount-current"
          className={`mt-3 flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-base ${
            hasDiscount ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-500'
          }`}
        >
          <span className="font-semibold">{t('currentDiscount')}</span>
          {hasDiscount ? (
            <span className="text-right font-bold">
              {currentType === 'PERCENT' ? `${currentValue / 100}%` : format(currentValue)}
              <span className="ml-2 font-semibold">(− {format(order.totals.discountAmount)})</span>
            </span>
          ) : (
            <span className="font-semibold">{t('noDiscount')}</span>
          )}
        </div>

        <div className="mt-4 flex gap-2">
          {(['PERCENT', 'FIXED'] as const).map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setType(tp)}
              aria-pressed={type === tp}
              className={`min-h-tap flex-1 select-none rounded-xl text-base font-semibold active:scale-95 ${
                type === tp ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-300'
              }`}
            >
              {tp === 'PERCENT' ? t('typePercent') : t('typeFixed')}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <label htmlFor="disc-value" className="mb-1 block text-base font-semibold text-gray-700">
            {type === 'PERCENT' ? t('percentLabel') : t('amountLabel')}
          </label>
          <input
            id="disc-value"
            type="number"
            inputMode="decimal"
            min={0}
            step={type === 'PERCENT' ? 1 : 'any'}
            value={valueStr}
            onChange={(e) => setValueStr(e.target.value)}
            placeholder={type === 'PERCENT' ? '10' : '0'}
            className="h-14 w-full rounded-xl border border-gray-300 px-4 text-lg outline-none focus:border-gray-900"
          />
        </div>

        <div className="mt-4 space-y-1 rounded-xl bg-gray-50 p-4 text-base">
          <div className="flex justify-between text-gray-600">
            <span>{t('discountPreview')}</span>
            <span className="font-semibold text-green-700">− {format(previewDiscount)}</span>
          </div>
          <div className="flex justify-between border-t border-gray-200 pt-1 text-gray-900">
            <span className="font-semibold">{t('newTotal')}</span>
            <span className="text-lg font-bold">{format(newTotal)}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onApply({ type, value: sendValue })}
          disabled={!valid || busy}
          className="mt-5 h-14 w-full select-none rounded-xl bg-gray-900 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-50"
        >
          {t('applyDiscount')}
        </button>

        {hasDiscount ? (
          <button
            type="button"
            onClick={onRemove}
            disabled={busy}
            className="mt-3 h-12 w-full select-none rounded-xl border border-red-200 text-base font-semibold text-red-600 active:scale-[0.98] disabled:opacity-50"
          >
            {t('removeDiscount')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
