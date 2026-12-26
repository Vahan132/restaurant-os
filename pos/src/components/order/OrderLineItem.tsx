'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { OrderItemResponse, OrderItemResponseStatus } from '@/api/generated/model';
import { useMoney } from '@/lib/useMoney';
import { isItemEditable } from '@/lib/orders';

const STATUS_BADGE: Record<OrderItemResponseStatus, string> = {
  NEW: 'bg-gray-200 text-gray-700',
  SENT: 'bg-blue-100 text-blue-700',
  PREPARING: 'bg-amber-100 text-amber-700',
  READY: 'bg-green-100 text-green-700',
  SERVED: 'bg-gray-100 text-gray-500',
  CANCELLED: 'bg-red-100 text-red-700',
};

interface OrderLineItemProps {
  item: OrderItemResponse;
  busy?: boolean;
  canEdit: boolean;
  canCancel?: boolean;
  /** Per-item "served" is available (permission + the POS_SERVED function). */
  canServe?: boolean;
  onQty: (itemId: string, qty: number) => void;
  onNote: (itemId: string, note: string) => void;
  onRemove: (itemId: string) => void;
  onCancel?: (itemId: string) => void;
  onServe?: (itemId: string) => void;
}

/** Sent to the kitchen and not yet handed over: can be served or cancelled. */
const LIVE_STATUSES = ['SENT', 'PREPARING', 'READY'];

/**
 * One order line as a single compact row, so a long order stays readable:
 * quantity · name (+ modifiers and the note underneath) · price · actions.
 * NEW lines get −/+ and note/remove; sent lines get served/cancel.
 */
export function OrderLineItem({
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
}: OrderLineItemProps) {
  const t = useTranslations('builder');
  const tActions = useTranslations('actions');
  const tStatus = useTranslations('itemStatus');
  const { format } = useMoney();

  const isNew = isItemEditable(item);
  const editable = isNew && canEdit;
  const live = LIVE_STATUSES.includes(item.status);
  const cancellable = Boolean(canCancel) && live && Boolean(onCancel);
  const servable = Boolean(canServe) && live && Boolean(onServe);
  const isReady = item.status === 'READY';
  const isServed = item.status === 'SERVED';

  const [note, setNote] = useState(item.note ?? '');
  const [noteOpen, setNoteOpen] = useState(false);
  useEffect(() => {
    setNote(item.note ?? '');
  }, [item.note]);

  function saveNote() {
    const next = note.trim();
    if ((item.note ?? '') !== next) onNote(item.id, next);
    setNoteOpen(false);
  }

  return (
    <div
      data-testid="order-line"
      data-status={item.status}
      className={`rounded-xl border bg-white px-2 py-1.5 ${busy ? 'opacity-60' : ''} ${
        isReady ? 'border-green-400 ring-1 ring-green-200' : 'border-gray-200'
      } ${isServed ? 'bg-gray-50' : ''}`}
    >
      <div className="flex items-center gap-2">
        {editable ? (
          <div className="flex shrink-0 select-none items-center">
            <button
              type="button"
              aria-label="decrease"
              disabled={busy || item.quantity <= 1}
              onClick={() => onQty(item.id, item.quantity - 1)}
              className="flex h-10 w-9 items-center justify-center rounded-l-lg border border-gray-300 text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              −
            </button>
            <span className="flex h-10 w-9 items-center justify-center border-y border-gray-300 text-base font-bold tabular-nums">
              {item.quantity}
            </span>
            <button
              type="button"
              aria-label="increase"
              disabled={busy || item.quantity >= 99}
              onClick={() => onQty(item.id, item.quantity + 1)}
              className="flex h-10 w-9 items-center justify-center rounded-r-lg border border-gray-300 text-xl font-bold text-gray-700 active:scale-95 disabled:opacity-40"
            >
              +
            </button>
          </div>
        ) : (
          <span
            className={`flex h-10 min-w-9 shrink-0 items-center justify-center rounded-lg px-1.5 text-base font-bold tabular-nums ${
              isServed ? 'bg-gray-100 text-gray-500' : 'bg-gray-100 text-gray-900'
            }`}
          >
            {item.quantity}×
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-[15px] font-semibold leading-tight ${
              isServed ? 'text-gray-500' : 'text-gray-900'
            }`}
          >
            {item.nameSnapshot}
          </p>
          {item.modifiers.length > 0 ? (
            <p className="truncate text-xs leading-tight text-gray-500">
              {item.modifiers.map((m) => m.nameSnapshot).join(', ')}
            </p>
          ) : null}
          {item.note && !noteOpen ? (
            <p
              data-testid="order-line-note"
              className="mt-0.5 line-clamp-2 text-xs font-medium leading-tight text-amber-800"
            >
              <span aria-hidden>✎ </span>
              {item.note}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span
            className={`text-[15px] font-bold tabular-nums ${isServed ? 'text-gray-500' : 'text-gray-900'}`}
          >
            {format(item.lineTotalAmount)}
          </span>
          {!isNew ? (
            <span
              className={`rounded-full px-1.5 py-px text-[10px] font-semibold uppercase leading-tight ${STATUS_BADGE[item.status]}`}
            >
              {tStatus(item.status)}
            </span>
          ) : null}
        </div>

        {editable ? (
          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              label={t('itemNotePlaceholder')}
              active={noteOpen || Boolean(item.note)}
              disabled={busy}
              onClick={() => setNoteOpen((v) => !v)}
            >
              ✎
            </IconButton>
            <IconButton label={t('remove')} tone="danger" disabled={busy} onClick={() => onRemove(item.id)}>
              ✕
            </IconButton>
          </div>
        ) : servable || cancellable ? (
          <div className="flex shrink-0 items-center gap-1">
            {servable ? (
              <button
                type="button"
                data-testid="serve-item"
                disabled={busy}
                onClick={() => onServe?.(item.id)}
                className={`flex h-10 select-none items-center gap-1 rounded-lg px-2.5 text-sm font-bold active:scale-95 disabled:opacity-50 ${
                  isReady
                    ? 'bg-green-600 text-white'
                    : 'bg-white text-green-700 ring-1 ring-inset ring-green-300'
                }`}
              >
                <span aria-hidden>✓</span>
                {tActions('serveItem')}
              </button>
            ) : null}
            {cancellable ? (
              <IconButton
                label={tActions('cancelItem')}
                tone="danger"
                disabled={busy}
                testId="cancel-item"
                onClick={() => onCancel?.(item.id)}
              >
                ✕
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </div>

      {editable && noteOpen ? (
        <div className="mt-1.5 flex items-center gap-1.5">
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveNote();
            }}
            onBlur={saveNote}
            placeholder={t('itemNotePlaceholder')}
            disabled={busy}
            className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-gray-900"
          />
        </div>
      ) : null}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  tone,
  active,
  testId,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'danger';
  active?: boolean;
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
      className={`flex h-10 w-10 select-none items-center justify-center rounded-lg border text-base font-bold active:scale-95 disabled:opacity-50 ${
        tone === 'danger'
          ? 'border-red-200 text-red-600'
          : active
            ? 'border-amber-300 bg-amber-50 text-amber-800'
            : 'border-gray-300 text-gray-600'
      }`}
    >
      {children}
    </button>
  );
}
