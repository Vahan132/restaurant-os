'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import {
  useRestaurantControllerSetSettings,
  useRestaurantControllerSettings,
} from '@/api/generated/restaurant/restaurant';
import { useMediaControllerPresignLogo } from '@/api/generated/media/media';
import type {
  RestaurantSettingsResponse,
  UpdateRestaurantSettingsDto,
} from '@/api/generated/model';
import {
  OpeningHoursEditor,
  defaultOpeningHours,
  parseOpeningHours,
  type OpeningHour,
} from '@/components/settings/opening-hours-editor';
import { CategorySlipPicker } from '@/components/settings/category-slip-picker';
import { PrintAgentSetup } from '@/components/settings/print-agent-setup';
import { ReceiptPrinterPairing } from '@/components/settings/receipt-printer-pairing';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/form';
import { ImageUpload } from '@/components/ui/image-upload';
import { Toggle } from '@/components/ui/toggle';
import { getErrorMessage } from '@/lib/api-error';
import { usePermission } from '@/lib/auth/use-permission';
import { PERMISSIONS } from '@/lib/permissions';
import {
  bpsToPercent,
  percentToBps,
  useSettingsInvalidation,
} from '@/lib/settings/use-settings-data';
import { toast } from '@/stores/toast';

type ToggleKey =
  | 'allowDiscounts'
  | 'requireApprovalForDiscount'
  | 'allowOrderCancellation'
  | 'requireApprovalForCancellation'
  | 'enableReservations'
  | 'enableKds'
  | 'allowManualTableStatus'
  | 'enableQrMenu'
  | 'enableCustomerOrdering'
  | 'showPriceDecimals';

/**
 * PRINT-1: receipt-printer config. Not in the generated model until the client
 * is regenerated, so it is read/written through this local shape.
 */
interface PrinterConfig {
  receiptPrinterEnabled: boolean;
  receiptPrinterConnection: 'USB' | 'SERIAL' | 'AGENT';
  receiptPrinterPaperWidthMm: number;
  receiptPrinterBaudRate: number;
  receiptPrinterAutoPrint: boolean;
  receiptPrinterCutPaper: boolean;
  receiptPrinterOpenDrawer: boolean;
  /** PRINT-2: one small slip per menu category after the receipt. */
  receiptPrinterCategorySlips: boolean;
  /** Menu category codes that get a slip; empty = every category. */
  receiptPrinterCategorySlipCodes: string[];
}

const DEFAULT_PRINTER: PrinterConfig = {
  receiptPrinterEnabled: false,
  receiptPrinterConnection: 'USB',
  receiptPrinterPaperWidthMm: 80,
  receiptPrinterBaudRate: 9600,
  receiptPrinterAutoPrint: false,
  receiptPrinterCutPaper: true,
  receiptPrinterOpenDrawer: false,
  receiptPrinterCategorySlips: false,
  receiptPrinterCategorySlipCodes: [],
};

const PAPER_WIDTHS = [80, 58];
const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

const TOGGLE_GROUPS: { group: string; keys: ToggleKey[] }[] = [
  { group: 'prices', keys: ['showPriceDecimals'] },
  { group: 'discounts', keys: ['allowDiscounts', 'requireApprovalForDiscount'] },
  { group: 'cancellations', keys: ['allowOrderCancellation', 'requireApprovalForCancellation'] },
  { group: 'reservations', keys: ['enableReservations'] },
  { group: 'kds', keys: ['enableKds'] },
  { group: 'tables', keys: ['allowManualTableStatus'] },
  { group: 'customer', keys: ['enableQrMenu', 'enableCustomerOrdering'] },
];

export function OperationsTab() {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  const canManage = usePermission(PERMISSIONS.SETTINGS_MANAGE);
  const { invalidateSettings } = useSettingsInvalidation();

  const { data, isLoading } = useRestaurantControllerSettings();
  const settings = data as RestaurantSettingsResponse | undefined;
  const setSettings = useRestaurantControllerSetSettings();
  const presignLogo = useMediaControllerPresignLogo();

  const [serviceFee, setServiceFee] = useState('0');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoKey, setLogoKey] = useState<string | undefined>(undefined);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [hours, setHours] = useState<OpeningHour[]>(defaultOpeningHours());
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({
    allowDiscounts: true,
    requireApprovalForDiscount: false,
    allowOrderCancellation: true,
    requireApprovalForCancellation: false,
    enableReservations: true,
    enableKds: true,
    allowManualTableStatus: false,
    enableQrMenu: false,
    enableCustomerOrdering: false,
    showPriceDecimals: false,
  });
  const [printer, setPrinter] = useState<PrinterConfig>(DEFAULT_PRINTER);
  const [feeError, setFeeError] = useState<string>();

  useEffect(() => {
    if (!settings) return;
    setServiceFee(bpsToPercent(settings.serviceFeeRateBps));
    setLogoUrl(settings.logoUrl ?? '');
    setLogoKey(settings.logoKey ?? undefined);
    setPhone(settings.phone ?? '');
    setAddress(settings.address ?? '');
    setReceiptFooter(settings.receiptFooter ?? '');
    setHours(parseOpeningHours(settings.openingHours));
    setToggles({
      allowDiscounts: settings.allowDiscounts,
      requireApprovalForDiscount: settings.requireApprovalForDiscount,
      allowOrderCancellation: settings.allowOrderCancellation,
      requireApprovalForCancellation: settings.requireApprovalForCancellation,
      enableReservations: settings.enableReservations,
      enableKds: settings.enableKds,
      allowManualTableStatus: settings.allowManualTableStatus,
      enableQrMenu: settings.enableQrMenu,
      enableCustomerOrdering: settings.enableCustomerOrdering,
      // PRICE-1: not in the generated model until the client is regenerated.
      showPriceDecimals: Boolean((settings as { showPriceDecimals?: boolean }).showPriceDecimals),
    });
    const saved = settings as Partial<PrinterConfig>;
    setPrinter({
      receiptPrinterEnabled: Boolean(saved.receiptPrinterEnabled),
      receiptPrinterConnection:
        saved.receiptPrinterConnection === 'SERIAL' || saved.receiptPrinterConnection === 'AGENT'
          ? saved.receiptPrinterConnection
          : 'USB',
      receiptPrinterPaperWidthMm:
        saved.receiptPrinterPaperWidthMm ?? DEFAULT_PRINTER.receiptPrinterPaperWidthMm,
      receiptPrinterBaudRate:
        saved.receiptPrinterBaudRate ?? DEFAULT_PRINTER.receiptPrinterBaudRate,
      receiptPrinterAutoPrint: Boolean(saved.receiptPrinterAutoPrint),
      receiptPrinterCutPaper:
        saved.receiptPrinterCutPaper ?? DEFAULT_PRINTER.receiptPrinterCutPaper,
      receiptPrinterOpenDrawer: Boolean(saved.receiptPrinterOpenDrawer),
      receiptPrinterCategorySlips: Boolean(saved.receiptPrinterCategorySlips),
      receiptPrinterCategorySlipCodes: saved.receiptPrinterCategorySlipCodes ?? [],
    });
  }, [settings]);

  const disabled = !canManage;

  const save = async () => {
    const bps = percentToBps(serviceFee);
    if (bps === null) {
      setFeeError(t('validation.serviceFee'));
      return;
    }
    if (hours.some((h) => !h.closed && h.open >= h.close)) {
      toast.error(t('validation.openBeforeClose'));
      return;
    }
    setFeeError(undefined);

    // Customer ordering requires the QR menu (backend computes
    // orderingEnabled = enableQrMenu && enableCustomerOrdering). Persist an
    // honest state: if the QR menu is off, ordering is forced off too.
    const effectiveToggles = {
      ...toggles,
      enableCustomerOrdering: toggles.enableQrMenu ? toggles.enableCustomerOrdering : false,
    };

    // NOTE: taxRateBps is intentionally never sent — the platform doesn't
    // handle tax, so we leave it untouched server-side.
    const payload: UpdateRestaurantSettingsDto & PrinterConfig = {
      serviceFeeRateBps: bps,
      logoUrl: logoKey ? undefined : logoUrl.trim() || undefined,
      logoKey: logoKey || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      receiptFooter: receiptFooter.trim() || undefined,
      openingHours: hours,
      ...effectiveToggles,
      ...printer,
    };
    try {
      await setSettings.mutateAsync({ data: payload });
      await invalidateSettings();
      toast.success(t('toast.settingsSaved'));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-2xl space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded-md bg-gray-100" />
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Field label={t('serviceFee')} error={feeError}>
        <input
          inputMode="decimal"
          className={`${inputClass} max-w-[10rem]`}
          value={serviceFee}
          disabled={disabled}
          onChange={(e) => setServiceFee(e.target.value)}
        />
      </Field>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">{t('contact')}</h2>
        <Field label={t('logoUrl')}>
          <input
            className={inputClass}
            value={logoUrl}
            disabled={disabled}
            onChange={(e) => {
              setLogoUrl(e.target.value);
              setLogoKey(undefined);
            }}
          />
          <span className="mt-1 block text-xs text-gray-500">{t('logoHint')}</span>
        </Field>
        <ImageUpload
          previewUrl={logoUrl || null}
          disabled={disabled}
          shape="square"
          presign={async (contentType) => {
            const r = await presignLogo.mutateAsync({ data: { contentType } });
            return { url: r.url, key: r.key };
          }}
          onUploaded={(key) => setLogoKey(key)}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('phone')}>
            <input
              className={inputClass}
              value={phone}
              disabled={disabled}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Field label={t('address')}>
            <input
              className={inputClass}
              value={address}
              disabled={disabled}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-900">{t('receipt')}</h2>
        <Field label={t('receiptFooter')}>
          <textarea
            className={inputClass}
            rows={2}
            value={receiptFooter}
            disabled={disabled}
            onChange={(e) => setReceiptFooter(e.target.value)}
          />
        </Field>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-900">{t('openingHours')}</h2>
        <OpeningHoursEditor value={hours} onChange={setHours} disabled={disabled} />
      </section>

      <section className="space-y-4">
        {TOGGLE_GROUPS.map(({ group, keys }) => (
          <div key={group} className="rounded-lg border border-gray-200 p-4">
            <h3 className="mb-1 text-sm font-semibold text-gray-900">{t(`groups.${group}`)}</h3>
            <div className="divide-y divide-gray-100">
              {keys.map((key) => {
                // Customer ordering depends on the QR menu being enabled.
                const lockedByQr = key === 'enableCustomerOrdering' && !toggles.enableQrMenu;
                return (
                  <Toggle
                    key={key}
                    label={t(`toggle.${key}`)}
                    description={
                      lockedByQr ? t('toggle.orderingRequiresQr') : t(`toggle.${key}Desc`)
                    }
                    checked={lockedByQr ? false : toggles[key]}
                    disabled={disabled || lockedByQr}
                    onChange={(v) => setToggles((prev) => ({ ...prev, [key]: v }))}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-gray-200 p-4">
        <h3 className="mb-1 text-sm font-semibold text-gray-900">{t('printer.title')}</h3>
        <p className="mb-2 text-xs text-gray-500">{t('printer.hint')}</p>
        <div className="divide-y divide-gray-100">
          <Toggle
            label={t('printer.enabled')}
            description={t('printer.enabledDesc')}
            checked={printer.receiptPrinterEnabled}
            disabled={disabled}
            onChange={(v) => setPrinter((prev) => ({ ...prev, receiptPrinterEnabled: v }))}
          />
        </div>
        {printer.receiptPrinterEnabled ? (
          <>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={t('printer.connection')}>
                <select
                  className={inputClass}
                  value={printer.receiptPrinterConnection}
                  disabled={disabled}
                  onChange={(e) =>
                    setPrinter((prev) => ({
                      ...prev,
                      receiptPrinterConnection:
                        e.target.value === 'SERIAL' || e.target.value === 'AGENT'
                          ? e.target.value
                          : 'USB',
                    }))
                  }
                >
                  <option value="USB">{t('printer.connectionUsb')}</option>
                  <option value="SERIAL">{t('printer.connectionSerial')}</option>
                  <option value="AGENT">{t('printer.connectionAgent')}</option>
                </select>
              </Field>
              <Field label={t('printer.paperWidth')}>
                <select
                  className={inputClass}
                  value={printer.receiptPrinterPaperWidthMm}
                  disabled={disabled}
                  onChange={(e) =>
                    setPrinter((prev) => ({
                      ...prev,
                      receiptPrinterPaperWidthMm: Number(e.target.value),
                    }))
                  }
                >
                  {PAPER_WIDTHS.map((w) => (
                    <option key={w} value={w}>
                      {t('printer.paperWidthMm', { mm: w })}
                    </option>
                  ))}
                </select>
              </Field>
              {printer.receiptPrinterConnection === 'SERIAL' ? (
                <Field label={t('printer.baudRate')}>
                  <select
                    className={inputClass}
                    value={printer.receiptPrinterBaudRate}
                    disabled={disabled}
                    onChange={(e) =>
                      setPrinter((prev) => ({
                        ...prev,
                        receiptPrinterBaudRate: Number(e.target.value),
                      }))
                    }
                  >
                    {BAUD_RATES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </div>
            {printer.receiptPrinterConnection === 'AGENT' ? (
              <PrintAgentSetup />
            ) : (
              <ReceiptPrinterPairing connection={printer.receiptPrinterConnection} />
            )}
            <div className="mt-2 divide-y divide-gray-100">
              <Toggle
                label={t('printer.autoPrint')}
                description={t('printer.autoPrintDesc')}
                checked={printer.receiptPrinterAutoPrint}
                disabled={disabled}
                onChange={(v) => setPrinter((prev) => ({ ...prev, receiptPrinterAutoPrint: v }))}
              />
              <Toggle
                label={t('printer.cutPaper')}
                description={t('printer.cutPaperDesc')}
                checked={printer.receiptPrinterCutPaper}
                disabled={disabled}
                onChange={(v) => setPrinter((prev) => ({ ...prev, receiptPrinterCutPaper: v }))}
              />
              <Toggle
                label={t('printer.openDrawer')}
                description={t('printer.openDrawerDesc')}
                checked={printer.receiptPrinterOpenDrawer}
                disabled={disabled}
                onChange={(v) => setPrinter((prev) => ({ ...prev, receiptPrinterOpenDrawer: v }))}
              />
              <Toggle
                label={t('printer.categorySlips')}
                description={t('printer.categorySlipsDesc')}
                checked={printer.receiptPrinterCategorySlips}
                disabled={disabled}
                onChange={(v) =>
                  setPrinter((prev) => ({ ...prev, receiptPrinterCategorySlips: v }))
                }
              />
            </div>
            {printer.receiptPrinterCategorySlips ? (
              <CategorySlipPicker
                codes={printer.receiptPrinterCategorySlipCodes}
                disabled={disabled}
                onChange={(codes) =>
                  setPrinter((prev) => ({ ...prev, receiptPrinterCategorySlipCodes: codes }))
                }
              />
            ) : null}
          </>
        ) : null}
      </section>

      {canManage && (
        <Button variant="primary" onClick={save} disabled={setSettings.isPending}>
          {tc('save')}
        </Button>
      )}
    </div>
  );
}
