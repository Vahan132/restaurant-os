'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useCategories } from '@/lib/menu/use-categories';

/**
 * PRINT-2: which menu categories get their own small slip after the receipt.
 * Categories are kept by `code` (the same in every branch); an empty list
 * means every category.
 */
export function CategorySlipPicker({
  codes,
  disabled,
  onChange,
}: {
  codes: string[];
  disabled?: boolean;
  onChange: (codes: string[]) => void;
}) {
  const t = useTranslations('settings.printer');
  const { categories, isLoading } = useCategories({ includeInactive: true });
  // "Only selected" with nothing ticked yet is a UI state only: saved, an empty
  // list means all categories.
  const [selecting, setSelecting] = useState(codes.length > 0);
  useEffect(() => {
    if (codes.length > 0) setSelecting(true);
  }, [codes.length]);

  const toggle = (code: string) =>
    onChange(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code]);

  return (
    <div className="mt-1 rounded-lg border border-gray-200 p-3">
      <p className="mb-2 text-sm font-medium text-gray-800">{t('categorySlipsWhich')}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-800">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            checked={!selecting}
            disabled={disabled}
            onChange={() => {
              setSelecting(false);
              onChange([]);
            }}
          />
          {t('categorySlipsAll')}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            checked={selecting}
            disabled={disabled}
            onChange={() => setSelecting(true)}
          />
          {t('categorySlipsSelected')}
        </label>
      </div>
      {selecting ? (
        <>
          {!isLoading && categories.length === 0 ? (
            <p className="mt-2 text-xs text-gray-500">{t('categorySlipsEmpty')}</p>
          ) : (
            <div className="mt-2 grid max-h-56 grid-cols-1 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">
              {categories.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm text-gray-800">
                  <input
                    type="checkbox"
                    checked={codes.includes(c.code)}
                    disabled={disabled}
                    onChange={() => toggle(c.code)}
                  />
                  <span className="min-w-0 truncate">{c.name}</span>
                </label>
              ))}
            </div>
          )}
          {codes.length === 0 && categories.length > 0 ? (
            <p className="mt-2 text-xs text-amber-700">{t('categorySlipsNone')}</p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
