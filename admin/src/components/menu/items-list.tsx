'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import {
  useItemsControllerAvailability,
  useItemsControllerRemove,
  useItemsControllerStatus,
} from '@/api/generated/menu-items/menu-items';
import {
  MenuItemResponseAvailability,
  MenuItemResponseStatus,
  SetItemAvailabilityDtoAvailability,
  SetItemStatusDtoStatus,
  type ItemsControllerListParams,
  type ItemsControllerListAvailability,
  type ItemsControllerListStatus,
  type MenuItemResponse,
} from '@/api/generated/model';
import { Can } from '@/components/auth/can';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/form';
import { useConfirm } from '@/components/ui/use-confirm';
import { getErrorMessage } from '@/lib/api-error';
import { useMenuInvalidation } from '@/lib/menu/use-menu-invalidation';
import { usePaginatedItems } from '@/lib/menu/use-paginated-items';
import { formatMoney } from '@/lib/money';
import { PERMISSIONS } from '@/lib/permissions';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';
import { toast } from '@/stores/toast';

const PAGE_SIZE = 20;

export function ItemsList({
  categoryId,
  onEditItem,
}: {
  categoryId: string;
  onEditItem: (item: MenuItemResponse | null) => void;
}) {
  const t = useTranslations('menu');
  const tc = useTranslations('common');
  const { data: restaurant } = useRestaurant();
  const currency = restaurant?.currency ?? 'USD';
  const { invalidateItems, invalidateItem, invalidateMenuTree } = useMenuInvalidation();
  const { ask, dialog } = useConfirm();

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<ItemsControllerListStatus | ''>('');
  const [availability, setAvailability] = useState<ItemsControllerListAvailability | ''>('');
  const [page, setPage] = useState(1);

  // Debounce the search box and reset to page 1 on any filter change.
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);
  useEffect(() => setPage(1), [categoryId, debounced, status, availability]);

  const params = useMemo<ItemsControllerListParams>(
    () => ({
      categoryId,
      page,
      limit: PAGE_SIZE,
      q: debounced || undefined,
      status: status || undefined,
      availability: availability || undefined,
    }),
    [categoryId, page, debounced, status, availability],
  );

  const { items, pagination, isLoading, isFetching } = usePaginatedItems(params, !!categoryId);

  const setItemAvailability = useItemsControllerAvailability();
  const setItemStatus = useItemsControllerStatus();
  const remove = useItemsControllerRemove();

  const refresh = (id?: string) =>
    Promise.all([invalidateItems(), invalidateMenuTree(), id ? invalidateItem(id) : null]);

  const toggleAvailability = async (item: MenuItemResponse) => {
    const nextAvailability =
      item.availability === MenuItemResponseAvailability.AVAILABLE
        ? SetItemAvailabilityDtoAvailability.UNAVAILABLE
        : SetItemAvailabilityDtoAvailability.AVAILABLE;
    try {
      await setItemAvailability.mutateAsync({
        id: item.id,
        data: { availability: nextAvailability },
      });
      await refresh(item.id);
      toast.success(t('toast.availabilityUpdated'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const toggleStatus = async (item: MenuItemResponse) => {
    const nextStatus =
      item.status === MenuItemResponseStatus.ACTIVE
        ? SetItemStatusDtoStatus.INACTIVE
        : SetItemStatusDtoStatus.ACTIVE;
    try {
      await setItemStatus.mutateAsync({ id: item.id, data: { status: nextStatus } });
      await refresh(item.id);
      toast.success(t('toast.statusUpdated'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const onDelete = async (item: MenuItemResponse) => {
    const ok = await ask({
      title: tc('confirm'),
      message: t('confirmDeleteItem'),
      confirmLabel: tc('delete'),
      cancelLabel: tc('cancel'),
      danger: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync({ id: item.id });
      await refresh();
      toast.success(t('toast.itemDeleted'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const hasNext = pagination?.hasNext ?? items.length === PAGE_SIZE;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <input
          className={`${inputClass} max-w-xs`}
          placeholder={t('search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className={`${inputClass} !w-auto`}
          value={status}
          onChange={(e) => setStatus(e.target.value as ItemsControllerListStatus | '')}
          aria-label={t('filterStatus')}
        >
          <option value="">
            {t('filterStatus')}: {tc('all')}
          </option>
          <option value={MenuItemResponseStatus.ACTIVE}>{t('active')}</option>
          <option value={MenuItemResponseStatus.INACTIVE}>{t('inactive')}</option>
        </select>
        <select
          className={`${inputClass} !w-auto`}
          value={availability}
          onChange={(e) => setAvailability(e.target.value as ItemsControllerListAvailability | '')}
          aria-label={t('filterAvailability')}
        >
          <option value="">
            {t('filterAvailability')}: {tc('all')}
          </option>
          <option value={MenuItemResponseAvailability.AVAILABLE}>{t('available')}</option>
          <option value={MenuItemResponseAvailability.UNAVAILABLE}>{t('unavailable')}</option>
        </select>
        <div className="ml-auto">
          <Can permission={PERMISSIONS.MENU_MANAGE}>
            <Button variant="primary" onClick={() => onEditItem(null)}>
              + {t('addItem')}
            </Button>
          </Can>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-canvas/60 p-4">
        {isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-36 animate-pulse rounded-xl bg-white" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-muted">{t('noItems')}</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {items.map((item) => {
              const stopped = item.availability !== MenuItemResponseAvailability.AVAILABLE;
              const inactive = item.status !== MenuItemResponseStatus.ACTIVE;
              return (
                <li
                  key={item.id}
                  className={`flex flex-col rounded-xl border bg-white p-3 ${
                    stopped
                      ? 'border-red-200 bg-[repeating-linear-gradient(-45deg,#fff_0_10px,#FDF1F2_10px_12px)]'
                      : 'border-line'
                  } ${inactive ? 'opacity-60' : ''}`}
                >
                  <div className="flex gap-3">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-brand-soft font-display text-lg font-extrabold text-brand">
                        {item.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-semibold leading-snug text-ink">
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-sm tabular-nums text-ink">
                        {formatMoney(item.priceAmount, currency)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {t(`station.${item.preparationStation}`)}
                        {inactive && ` · ${t('inactive')}`}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 border-t border-line pt-2.5 text-sm">
                    {/* Stop-list toggle has its own right (iiko F_EM). */}
                    <Can
                      permission={PERMISSIONS.MENU_STOP_LIST}
                      fallback={
                        <span className={stopped ? 'font-semibold text-red-700' : 'text-ink-muted'}>
                          {stopped ? t('onStopList') : t('available')}
                        </span>
                      }
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!stopped}
                        aria-label={t('availableSwitch', { name: item.name })}
                        disabled={setItemAvailability.isPending}
                        onClick={() => toggleAvailability(item)}
                        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                          stopped ? 'bg-line-strong' : 'bg-green-600'
                        }`}
                      >
                        <span
                          className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all ${
                            stopped ? 'left-[3px]' : 'left-[19px]'
                          }`}
                        />
                      </button>
                      <span className={stopped ? 'font-semibold text-red-700' : 'text-ink-muted'}>
                        {stopped ? t('onStopList') : t('available')}
                      </span>
                    </Can>
                    <span className="flex-1" />
                    <Button size="sm" variant="secondary" onClick={() => onEditItem(item)}>
                      {tc('edit')}
                    </Button>
                  </div>

                  <Can permission={PERMISSIONS.MENU_MANAGE}>
                    <div className="mt-1.5 flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => toggleStatus(item)}>
                        {inactive ? t('activate') : t('deactivate')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => onDelete(item)}>
                        {tc('delete')}
                      </Button>
                    </div>
                  </Can>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-line px-4 py-2 text-sm">
        <span className="text-gray-500">
          {t('page', { page })}
          {isFetching ? ' …' : ''}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
          >
            {t('prev')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPage((p) => p + 1)}
            disabled={!hasNext}
          >
            {t('next')}
          </Button>
        </div>
      </div>

      {dialog}
    </div>
  );
}
