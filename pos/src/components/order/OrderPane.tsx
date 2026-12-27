'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { OrderResponse } from '@/api/generated/model';
import { isItemEditable, visibleItems } from '@/lib/orders';
import type { useOrderBuilder } from '@/lib/useOrderBuilder';
import type { useOrderActions } from '@/lib/useOrderActions';
import { OrderLineActions, OrderLineItem, lineCapabilities } from './OrderLineItem';
import { TotalsPanel } from './TotalsPanel';
import { OrderActionsToolbar } from './OrderActionsToolbar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface OrderPaneProps {
  order: OrderResponse;
  builder: ReturnType<typeof useOrderBuilder>;
  actions: ReturnType<typeof useOrderActions>;
}

const LINE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-1.5';

/**
 * Right pane: actions toolbar, line items, order note, totals, send + checkout.
 * Lines are small cards in two groups: "not sent to kitchen" (added but not
 * ordered yet) and "ordered". Tapping a card docks its actions under the grid.
 */
export function OrderPane({ order, builder, actions }: OrderPaneProps) {
  const t = useTranslations('builder');
  const tActions = useTranslations('actions');
  const router = useRouter();
  const items = visibleItems(order);
  const unsent = items.filter(isItemEditable);
  const ordered = items.filter((i) => !isItemEditable(i));
  const canSend = unsent.length > 0 && builder.canEdit;
  const linePerms = {
    canEdit: builder.canEdit,
    canCancel: actions.canCancel,
    canServe: actions.canServe,
  };

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? items.find((i) => i.id === selectedId) : undefined;
  const selectedActionable = selected ? lineCapabilities(selected, linePerms).actionable : false;

  /** Checkout was tapped while some lines are still unsent — ask to send first. */
  const [unsentPrompt, setUnsentPrompt] = useState(false);

  function goToCheckout() {
    router.push(`/orders/${order.id}/checkout`);
  }

  function renderLine(item: (typeof items)[number]) {
    const selectable = lineCapabilities(item, linePerms).actionable;
    return (
      <OrderLineItem
        key={item.id}
        item={item}
        busy={builder.itemBusy(item.id) || actions.servingItemId === item.id}
        selected={item.id === selectedId}
        onSelect={
          selectable ? (id) => setSelectedId((cur) => (cur === id ? null : id)) : undefined
        }
        canServe={actions.canServe}
        onServe={(itemId) => void actions.serveItem(itemId)}
      />
    );
  }

  const [orderNote, setOrderNote] = useState(order.note ?? '');
  useEffect(() => {
    setOrderNote(order.note ?? '');
  }, [order.note]);

  const [cancelItemId, setCancelItemId] = useState<string | null>(null);
  const cancelTarget = cancelItemId ? items.find((i) => i.id === cancelItemId) : undefined;

  /**
   * Cancel a sent item. No reason box: when a manager must approve, their
   * approval popup is the only step; otherwise a plain confirm.
   */
  function requestCancelItem(itemId: string) {
    if (actions.cancelNeedsApproval) {
      void actions.cancelItem(itemId, tActions('cancelItemReason'));
    } else {
      setCancelItemId(itemId);
    }
  }

  return (
    <div className="flex h-full flex-col bg-gray-50">
      <div className="border-b border-gray-200 bg-white px-2 py-2">
        <OrderActionsToolbar order={order} actions={actions} />
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {items.length === 0 ? (
          <p className="p-6 text-center text-base text-gray-400">{t('emptyOrder')}</p>
        ) : null}

        {unsent.length > 0 ? (
          <section data-testid="unsent-items">
            <h3 className="mb-1 flex items-center gap-1.5 px-0.5 text-xs font-bold uppercase tracking-wide text-amber-800">
              <span aria-hidden className="h-2 w-2 rounded-full bg-amber-500" />
              {t('notSentSection')} · {unsent.length}
            </h3>
            <div className={LINE_GRID}>{unsent.map(renderLine)}</div>
          </section>
        ) : null}

        {ordered.length > 0 ? (
          <section data-testid="ordered-items">
            <h3 className="mb-1 px-0.5 text-xs font-bold uppercase tracking-wide text-gray-500">
              {t('orderedSection')} · {ordered.length}
            </h3>
            <div className={LINE_GRID}>{ordered.map(renderLine)}</div>
          </section>
        ) : null}
      </div>

      {selected && selectedActionable ? (
        <OrderLineActions
          item={selected}
          busy={builder.itemBusy(selected.id) || actions.servingItemId === selected.id}
          canEdit={builder.canEdit}
          canCancel={actions.canCancel}
          canServe={actions.canServe}
          onServe={(itemId) => void actions.serveItem(itemId)}
          onQty={(itemId, qty) => builder.edit(itemId, { quantity: qty })}
          onNote={(itemId, note) => builder.edit(itemId, { note })}
          onRemove={(itemId) => builder.remove(itemId)}
          onCancel={requestCancelItem}
          onClose={() => setSelectedId(null)}
        />
      ) : null}

      <div className="space-y-2 border-t border-gray-200 bg-white p-2">
        {builder.canEdit ? (
          <input
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            onBlur={() => {
              if ((order.note ?? '') !== orderNote) builder.setNote(orderNote);
            }}
            placeholder={t('orderNotePlaceholder')}
            className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-gray-900"
          />
        ) : order.note ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
            <span aria-hidden>✎ </span>
            {order.note}
          </p>
        ) : null}

        <TotalsPanel totals={order.totals} />

        <div className="flex gap-2">
          {canSend ? (
            <button
              type="button"
              onClick={() => builder.sendToKitchen()}
              disabled={builder.sending}
              className="h-14 flex-1 select-none rounded-xl bg-emerald-600 px-2 text-base font-bold text-white transition active:scale-[0.98] disabled:opacity-50"
            >
              {builder.sending ? t('sending') : t('sendToKitchenCount', { count: unsent.length })}
            </button>
          ) : null}
          <button
            type="button"
            data-testid="go-to-checkout"
            onClick={() => (canSend ? setUnsentPrompt(true) : goToCheckout())}
            className={`h-14 flex-1 select-none rounded-xl bg-gray-900 px-2 font-bold text-white transition active:scale-[0.98] ${
              canSend ? 'text-base' : 'text-lg'
            }`}
          >
            {tActions('checkout')}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={unsentPrompt}
        title={t('unsentTitle')}
        body={t('unsentBody', { count: unsent.length })}
        confirmLabel={t('sendToKitchen')}
        cancelLabel={t('unsentBack')}
        busy={builder.sending}
        onConfirm={async () => {
          const sent = await builder.sendToKitchen();
          setUnsentPrompt(false);
          if (sent) goToCheckout();
        }}
        onCancel={() => setUnsentPrompt(false)}
      />

      <ConfirmDialog
        open={Boolean(cancelItemId)}
        title={tActions('cancelItemTitle')}
        body={cancelTarget ? `${cancelTarget.quantity}× ${cancelTarget.nameSnapshot}` : undefined}
        confirmLabel={tActions('cancelItem')}
        cancelLabel={tActions('keepItem')}
        busy={actions.cancelling}
        onConfirm={async () => {
          const itemId = cancelItemId;
          setCancelItemId(null);
          if (itemId) await actions.cancelItem(itemId, tActions('cancelItemReason'));
        }}
        onCancel={() => setCancelItemId(null)}
      />
    </div>
  );
}
