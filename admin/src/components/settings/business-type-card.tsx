'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import customInstance from '@/api/mutator';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/api-error';
import { usePermission } from '@/lib/auth/use-permission';
import { useEdgeMode } from '@/lib/edge/use-edge-mode';
import { useFeatures, type BusinessType } from '@/lib/features/use-features';
import { PERMISSIONS } from '@/lib/permissions';
import { toast } from '@/stores/toast';

const TYPES: BusinessType[] = ['RESTAURANT', 'BAR', 'ENTERTAINMENT', 'MIXED'];

/**
 * BIZTYPE-1 — Settings → Profile: what kind of place this is. Changes the
 * wording of the apps, the POS home and the default features (e.g. Rooms);
 * the plan still decides what's available.
 */
export function BusinessTypeCard() {
  const t = useTranslations('settings.businessType');
  const tc = useTranslations('common');
  const qc = useQueryClient();
  const { businessType, isLoading } = useFeatures();
  const canManage = usePermission(PERMISSIONS.SETTINGS_MANAGE, 'restaurant');
  const { isEdge } = useEdgeMode();
  const [picked, setPicked] = useState<BusinessType | null>(null);
  const [saving, setSaving] = useState(false);
  const current = picked ?? businessType;
  const editable = canManage && !isEdge;

  async function save() {
    if (!picked || picked === businessType) return;
    setSaving(true);
    try {
      await customInstance({
        url: '/features/business-type',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        data: { businessType: picked },
      });
      await qc.invalidateQueries({ queryKey: ['features'] });
      setPicked(null);
      toast.success(t('saved'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-3 rounded-lg border border-gray-200 bg-white p-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900">{t('title')}</h2>
        <p className="text-xs text-gray-500">{t('hint')}</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TYPES.map((type) => (
          <button
            key={type}
            type="button"
            disabled={!editable || isLoading}
            onClick={() => setPicked(type)}
            className={`rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed ${
              current === type
                ? 'border-brand bg-brand/5 ring-1 ring-brand'
                : 'border-gray-200 hover:bg-gray-50'
            }`}
          >
            <span className="block text-sm font-semibold text-gray-900">{t(`types.${type}.name`)}</span>
            <span className="mt-0.5 block text-xs text-gray-500">{t(`types.${type}.body`)}</span>
          </button>
        ))}
      </div>
      {editable && picked && picked !== businessType && (
        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={save} disabled={saving}>
            {tc('save')}
          </Button>
          <span className="text-xs text-gray-500">{t('changeNote')}</span>
        </div>
      )}
    </div>
  );
}
