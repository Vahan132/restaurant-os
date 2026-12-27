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
  /** Tapping an unsent card opens its note editor. */
  onSelect?: (itemId: string) => void;
  canEdit: boolean;
  canCancel?: boolean;
  /** Per-item "served" is available (permission + the POS_SERVED function). */
  canServe?: boolean;
  onQty: (itemId: string, qty: number) => void;
  onRemove: (itemId: string) => void;
  onCancel?: (itemId: string) => void;
  onServe?: (itemId: string) => void;
}

/**
 * One order line as a small card, so several fit per row and a long order stays
 * on screen. A NEW line is NOT ordered yet — it is drawn dashed/amber with a
 * "Not sent" badge until it is sent to the kitchen. The controls sit on the
 * card: −/+ and remove for unsent lines, served and cancel for lines in the
 * kitchen. Tapping an unsent card opens its note in {@link OrderLineActions}.
 */
export function OrderLineItem({
  item,
  busy,
  selected,
  onSelect,
  canEdit,
  canCancel,
  canServe,
  onQty,
  onRemove,
  onCancel,
  onServe,
}: OrderLineItemProps) {
  const t = useTranslations('builder');
  const tActions = useTranslations('actions');
  const tStatus = useTranslations('itemStatus');
  const { format } = useMoney();

  const isNew = isItemEditable(item);
  const isReady = item.status === 'READY';
  const isServed = item.status === 'SERVED';
  const caps = lineCapabilities(item, { canEdit, canCancel, canServe });
  const editable = caps.editable;
  const servable = caps.servable && Boolean(onServe);
  const cancellable = caps.cancellable && Boolean(onCancel);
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
      className={`flex min-h-[104px] select-none flex-col gap-1 rounded-xl border p-2.5 text-left ${tone} ${
        busy ? 'opacity-60' : ''
      } ${selected ? 'ring-2 ring-gray-900' : ''} ${selectable ? 'cursor-pointer active:scale-[0.98]' : ''}`}
    >
      <p
        className={`line-clamp-2 text-sm font-semibold leading-tight ${
          isServed ? 'text-gray-500' : 'text-gray-900'
        }`}
      >
        <span className="font-bold tabular-nums">{item.quantity}× </span>
        {item.nameSnapshot}
      </p>
      {item.modifiers.length > 0 ? (
        <p className="truncate text-xs leading-tight text-gray-500">
          {item.modifiers.map((m) => m.nameSnapshot).join(', ')}
        </p>
      ) : null}
      {item.note ? (
        <p
          data-testid="order-line-note"
          className="truncate text-xs font-medium leading-tight text-amber-800"
        >
          <span aria-hidden>✎ </span>
          {item.note}
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-1 pt-0.5">
        <span
          className={`text-sm font-bold tabular-nums leading-tight ${
            isServed ? 'text-gray-500' : 'text-gray-900'
          }`}
        >
          {format(item.lineTotalAmount)}
        </span>
        <span
          className={`min-w-0 truncate rounded-full px-1.5 py-px text-[10px] font-semibold uppercase leading-tight ${STATUS_BADGE[item.status]}`}
        >
          {isNew ? t('notSent') : tStatus(item.status)}
        </span>
      </div>

      {editable ? (
        // Clicks on the controls must not toggle the card's note editor.
        <div className="flex items-center justify-between gap-1" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center">
            <button
              type="button"
              aria-label="decrease"
              disabled={busy || item.quantity <= 1}
              onClick={() => onQty(item.id, item.quantity - 1)}
              className="flex h-10 w-10 items-center justify-center rounded-l-lg border border-gray-300 bg-white text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              −
            </button>
            <span className="flex h-10 w-8 items-center justify-center border-y border-gray-300 bg-white text-base font-bold tabular-nums">
              {item.quantity}
            </span>
            <button
              type="button"
              aria-label="increase"
              disabled={busy || item.quantity >= 99}
              onClick={() => onQty(item.id, item.quantity + 1)}
              className="flex h-10 w-10 items-center justify-center rounded-r-lg border border-gray-300 bg-white text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              +
            </button>
          </div>
          <CardIconButton label={t('remove')} disabled={busy} onClick={() => onRemove(item.id)}>
            ✕
          </CardIconButton>
        </div>
      ) : servable || cancellable ? (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {servable ? (
            <button
              type="button"
              data-testid="serve-item"
              disabled={busy}
              onClick={() => onServe?.(item.id)}
              className={`flex h-10 min-w-0 flex-1 items-center justify-center gap-1 rounded-lg px-2 text-sm font-bold active:scale-95 disabled:opacity-50 ${
                isReady
                  ? 'bg-green-600 text-white'
                  : 'bg-white text-green-700 ring-1 ring-inset ring-green-300'
              }`}
            >
              <span aria-hidden>✓</span>
              <span className="truncate">{tActions('serveItem')}</span>
            </button>
          ) : null}
          {cancellable ? (
            <CardIconButton
              label={tActions('cancelItem')}
              testId="cancel-item"
              disabled={busy}
              onClick={() => onCancel?.(item.id)}
            >
              ✕
            </CardIconButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CardIconButton({
  label,
  onClick,
  disabled,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white text-base font-bold text-red-600 active:scale-95 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

interface OrderLineActionsProps {
  item: OrderItemResponse;
  busy?: boolean;
  onNote: (itemId: string, note: string) => void;
  onClose: () => void;
}

/** Note editor for the selected unsent line, docked under the card grid. */
export function OrderLineActions({ item, busy, onNote, onClose }: OrderLineActionsProps) {
  const t = useTranslations('builder');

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
      <p className="truncate text-sm font-semibold text-gray-900">
        {item.quantity}× {item.nameSnapshot}
      </p>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          autoFocus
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
          aria-label={t('closeItem')}
          title={t('closeItem')}
          onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-base font-bold text-gray-600 active:scale-95"
        >
          ✓
        </button>
      </div>
    </div>
  );
}
