'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/api-error';
import {
  forgetPrinters,
  pairedPrinterLabel,
  pairPrinter,
  unsupportedReason,
  type PrinterConnection,
  type Unsupported,
} from '@/lib/receipt-printer-pairing';
import { toast } from '@/stores/toast';

/**
 * PRINT-1 — "connect the printer on this computer". A browser permission, not a
 * saved setting: it applies only to the computer/browser it is clicked on, and
 * (same site address) to the POS opened in that browser.
 */
export function ReceiptPrinterPairing({ connection }: { connection: PrinterConnection }) {
  const t = useTranslations('settings.printer');
  const [unsupported, setUnsupported] = useState<Unsupported | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setUnsupported(unsupportedReason(connection));
    pairedPrinterLabel(connection)
      .then((found) => {
        if (!cancelled) setLabel(found);
      })
      .catch(() => {
        if (!cancelled) setLabel(null);
      });
    return () => {
      cancelled = true;
    };
  }, [connection]);

  const onConnect = async () => {
    setBusy(true);
    try {
      const picked = await pairPrinter(connection);
      if (picked) {
        setLabel(picked);
        toast.success(t('pairConnected', { name: picked }));
      }
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onForget = async () => {
    setBusy(true);
    try {
      await forgetPrinters(connection);
      setLabel(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-md bg-gray-50 p-3">
      <p className="text-sm font-medium text-gray-900">{t('pairTitle')}</p>
      <p className="mt-0.5 text-xs text-gray-500">{t('pairHint')}</p>
      {unsupported ? (
        <p className="mt-2 text-sm text-amber-700">
          {unsupported === 'insecure' ? t('pairInsecure') : t('pairBrowser')}
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={`text-sm font-medium ${label ? 'text-green-700' : 'text-gray-600'}`}
            data-testid="printer-pair-status"
          >
            {label ? t('pairStatusConnected', { name: label }) : t('pairStatusNone')}
          </span>
          <Button size="sm" variant="secondary" onClick={onConnect} disabled={busy}>
            {label ? t('pairChange') : t('pairConnect')}
          </Button>
          {label ? (
            <Button size="sm" variant="secondary" onClick={onForget} disabled={busy}>
              {t('pairForget')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
