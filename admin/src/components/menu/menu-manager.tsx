'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { MenuItemResponse } from '@/api/generated/model';
import { CategoriesPanel } from '@/components/menu/categories-panel';
import { ItemEditorDrawer } from '@/components/menu/item-editor-drawer';
import { ItemsList } from '@/components/menu/items-list';
import { useCategories } from '@/lib/menu/use-categories';
import { useRestaurant } from '@/lib/restaurant/use-restaurant';

export function MenuManager() {
  const t = useTranslations('menu');
  const { data: restaurant } = useRestaurant();
  const currency = restaurant?.currency ?? 'USD';

  const { categories } = useCategories({ includeInactive: true });

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{
    open: boolean;
    itemId: string | null;
    tab: 'details' | 'recipe';
  }>({
    open: false,
    itemId: null,
    tab: 'details',
  });

  // Auto-select the first category once loaded.
  useEffect(() => {
    if (!selectedCategoryId && categories.length > 0) {
      setSelectedCategoryId(categories[0]!.id);
    }
  }, [categories, selectedCategoryId]);

  // Deep-link support (e.g. from Menu Costing): /menu?itemId=<id>&tab=recipe
  // opens that item's editor directly. Read once on mount, client-side, to
  // avoid needing a Suspense boundary around useSearchParams.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const itemId = sp.get('itemId');
    if (itemId) {
      setDrawer({
        open: true,
        itemId,
        tab: sp.get('tab') === 'recipe' ? 'recipe' : 'details',
      });
    }
  }, []);

  const openEditor = (item: MenuItemResponse | null) =>
    setDrawer({ open: true, itemId: item?.id ?? null, tab: 'details' });
  const closeEditor = () => setDrawer({ open: false, itemId: null, tab: 'details' });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-gray-900 sm:text-2xl">{t('title')}</h1>

      <div className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white md:h-[calc(100dvh-9rem)] md:flex-row">
        <div className="h-64 w-full shrink-0 border-b border-gray-200 md:h-auto md:w-72 md:border-b-0 md:border-r">
          <CategoriesPanel selectedId={selectedCategoryId} onSelect={setSelectedCategoryId} />
        </div>
        <div className="min-h-[60dvh] min-w-0 flex-1 md:min-h-0">
          {selectedCategoryId ? (
            <ItemsList categoryId={selectedCategoryId} onEditItem={openEditor} />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-sm text-gray-500">
              {t('selectCategory')}
            </div>
          )}
        </div>
      </div>

      {drawer.open && (
        <ItemEditorDrawer
          key={drawer.itemId ?? 'new'}
          itemId={drawer.itemId}
          categoryId={selectedCategoryId}
          categories={categories}
          currency={currency}
          initialTab={drawer.tab}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}
