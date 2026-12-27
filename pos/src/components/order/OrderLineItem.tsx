'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { OrderItemResponse, OrderItemResponseStatus } from '@/api/generated/model';
import { useMoney } from '@/lib/useMoney';
import { isItemEditable } from '@/lib/orders';

const STATUS_BADGE: Record<OrderItemResponseStatus, string> = {
  NEW: 'bg-amber-200 text-amber-900',
  SENT: 'bg-blue-100 text-blue-700',
  PREPARING: 'bg-amber-100 text-amber-700',
  READY: 'bg-green-100 text-green-700',
  SERVED: 'bg-gray-100 text-gray-500',
  CANCELLED: 'bg-red-100 text-red-700',
};

/** Sent to the kitchen and not yet handed over: can be served or cancelled. */
const LIVE_STATUSES = ['SENT', 'PREPARING', 'READY'];

/** What the current user can do with a line, given its status. */
export function lineCapabilities(
  item: Pick<OrderItemResponse, 'status'>,
  perms: { canEdit: boolean; canCancel?: boolean; canServe?: boolean },
) {
  const live = LIVE_STATUSES.includes(item.status);
  const editable = isItemEditable(item) && perms.canEdit;
  const servable = Boolean(perms.canServe) && live;
  const cancellable = Boolean(perms.canCancel) && live;
  return { editable, servable, cancellable, actionable: editable || servable || cancellable };
}

interface OrderLineItemProps {
  item: OrderItemResponse;
  busy?: boolean;
  selected?: boolean;
  /** Tapping the card opens its actions (qty / note / remove / cancel). */
  onSelect?: (itemId: string) => void;
  /** Per-item "served" is available (permission + the POS_SERVED function). */
  canServe?: boolean;
  onServe?: (itemId: string) => void;
}

/**
 * One order line as a small card, so several fit per row and a long order stays
 * on screen. A NEW line is NOT ordered yet — it is drawn dashed/amber with a
 * "Not sent" badge until it is sent to the kitchen. Editing happens in
 * {@link OrderLineActions}, opened by tapping the card; only the frequent
 * one-tap "served" stays on the card itself.
 */
export function OrderLineItem({
  item,
  busy,
  selected,
  onSelect,
  canServe,
  onServe,
}: OrderLineItemProps) {
  const t = useTranslations('builder');
  const tActions = useTranslations('actions');
  const tStatus = useTranslations('itemStatus');
  const { format } = useMoney();

  const isNew = isItemEditable(item);
  const isReady = item.status === 'READY';
  const isServed = item.status === 'SERVED';
  const servable = Boolean(canServe) && LIVE_STATUSES.includes(item.status) && Boolean(onServe);
  const selectable = Boolean(onSelect);

  const tone = isNew
    ? 'border-dashed border-amber-400 bg-amber-50'
    : isReady
      ? 'border-green-400 bg-white'
      : isServed
        ? 'border-gray-200 bg-gray-50'
        : 'border-gray-200 bg-white';

  return (
    <div
      data-testid="order-line"
      data-status={item.status}
      role={selectable ? 'button' : undefined}
      tabIndex={selectable ? 0 : undefined}
      aria-pressed={selectable ? Boolean(selected) : undefined}
      onClick={selectable ? () => onSelect?.(item.id) : undefined}
      onKeyDown={
        selectable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect?.(item.id);
              }
            }
          : undefined
      }
      className={`flex min-h-[68px] select-none flex-col gap-1 rounded-xl border p-2 text-left ${tone} ${
        busy ? 'opacity-60' : ''
      } ${selected ? 'ring-2 ring-gray-900' : ''} ${selectable ? 'cursor-pointer active:scale-[0.98]' : ''}`}
    >
      <p
        className={`line-clamp-2 text-[13px] font-semibold leading-tight ${
          isServed ? 'text-gray-500' : 'text-gray-900'
        }`}
      >
        <span className="font-bold tabular-nums">{item.quantity}× </span>
        {item.nameSnapshot}
      </p>
      {item.modifiers.length > 0 ? (
        <p className="truncate text-[11px] leading-tight text-gray-500">
          {item.modifiers.map((m) => m.nameSnapshot).join(', ')}
        </p>
      ) : null}
      {item.note ? (
        <p
          data-testid="order-line-note"
          className="truncate text-[11px] font-medium leading-tight text-amber-800"
        >
          <span aria-hidden>✎ </span>
          {item.note}
        </p>
      ) : null}

      <div className="mt-auto flex items-end justify-between gap-1">
        <div className="flex min-w-0 flex-col items-start gap-0.5">
          <span
            className={`text-[13px] font-bold tabular-nums leading-tight ${
              isServed ? 'text-gray-500' : 'text-gray-900'
            }`}
          >
            {format(item.lineTotalAmount)}
          </span>
          <span
            className={`max-w-full truncate rounded-full px-1.5 py-px text-[10px] font-semibold uppercase leading-tight ${STATUS_BADGE[item.status]}`}
          >
            {isNew ? t('notSent') : tStatus(item.status)}
          </span>
        </div>
        {servable ? (
          <button
            type="button"
            data-testid="serve-item"
            aria-label={tActions('serveItem')}
            title={tActions('serveItem')}
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onServe?.(item.id);
            }}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-bold active:scale-95 disabled:opacity-50 ${
              isReady
                ? 'bg-green-600 text-white'
                : 'bg-white text-green-700 ring-1 ring-inset ring-green-300'
            }`}
          >
            ✓
          </button>
        ) : null}
      </div>
    </div>
  );
}

interface OrderLineActionsProps {
  item: OrderItemResponse;
  busy?: boolean;
  canEdit: boolean;
  canCancel?: boolean;
  canServe?: boolean;
  onQty: (itemId: string, qty: number) => void;
  onNote: (itemId: string, note: string) => void;
  onRemove: (itemId: string) => void;
  onCancel?: (itemId: string) => void;
  onServe?: (itemId: string) => void;
  onClose: () => void;
}

/**
 * Action bar for the selected line, docked under the card grid. Unsent lines
 * get −/+, note and remove; lines already in the kitchen get served/cancel.
 */
export function OrderLineActions({
  item,
  busy,
  canEdit,
  canCancel,
  canServe,
  onQty,
  onNote,
  onRemove,
  onCancel,
  onServe,
  onClose,
}: OrderLineActionsProps) {
  const t = useTranslations('builder');
  const tActions = useTranslations('actions');
  const { editable, servable, cancellable } = lineCapabilities(item, {
    canEdit,
    canCancel: Boolean(canCancel) && Boolean(onCancel),
    canServe: Boolean(canServe) && Boolean(onServe),
  });

  const [note, setNote] = useState(item.note ?? '');
  useEffect(() => {
    setNote(item.note ?? '');
  }, [item.id, item.note]);

  function saveNote() {
    const next = note.trim();
    if ((item.note ?? '') !== next) onNote(item.id, next);
  }

  return (
    <div
      data-testid="order-line-actions"
      className={`border-t border-gray-300 bg-white px-2 py-1.5 ${busy ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">
          {item.quantity}× {item.nameSnapshot}
        </p>
        <button
          type="button"
          aria-label={t('closeItem')}
          title={t('closeItem')}
          onClick={onClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base font-bold text-gray-500 active:scale-95"
        >
          ✕
        </button>
      </div>

      {editable ? (
        <div className="mt-1 flex items-center gap-1.5">
          <div className="flex shrink-0 select-none items-center">
            <button
              type="button"
              aria-label="decrease"
              disabled={busy || item.quantity <= 1}
              onClick={() => onQty(item.id, item.quantity - 1)}
              className="flex h-11 w-11 items-center justify-center rounded-l-lg border border-gray-300 text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              −
            </button>
            <span className="flex h-11 w-10 items-center justify-center border-y border-gray-300 text-base font-bold tabular-nums">
              {item.quantity}
            </span>
            <button
              type="button"
              aria-label="increase"
              disabled={busy || item.quantity >= 99}
              onClick={() => onQty(item.id, item.quantity + 1)}
              className="flex h-11 w-11 items-center justify-center rounded-r-lg border border-gray-300 text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              +
            </button>
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={saveNote}
            placeholder={t('itemNotePlaceholder')}
            disabled={busy}
            className="h-11 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-gray-900"
          />
          <button
            type="button"
            aria-label={t('remove')}
            title={t('remove')}
            disabled={busy}
            onClick={() => onRemove(item.id)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-red-200 text-base font-bold text-red-600 active:scale-95 disabled:opacity-50"
          >
            ✕
          </button>
        </div>
      ) : servable || cancellable ? (
        <div className="mt-1 flex items-center gap-1.5">
          {servable ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onServe?.(item.id)}
              className="flex h-11 flex-1 select-none items-center justify-center gap-1 rounded-lg bg-green-600 px-3 text-sm font-bold text-white active:scale-95 disabled:opacity-50"
            >
              <span aria-hidden>✓</span>
              {tActions('serveItem')}
            </button>
          ) : null}
          {cancellable ? (
            <button
              type="button"
              data-testid="cancel-item"
              disabled={busy}
              onClick={() => onCancel?.(item.id)}
              className="flex h-11 flex-1 select-none items-center justify-center gap-1 rounded-lg border border-red-200 px-3 text-sm font-bold text-red-600 active:scale-95 disabled:opacity-50"
            >
              <span aria-hidden>✕</span>
              {tActions('cancelItem')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
