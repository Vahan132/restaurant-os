'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from '@/lib/toast';
import { printWithDialog } from './printDialog';
import { useReceiptPrinter, type PrintOptions, type PrintOutcome } from './useReceiptPrinter';

/**
 * PRINT-1 — print one `.receipt-print` block. Attach `ref` to the block and call
 * `print()` from the Print button: it goes straight to the till's paired printer
 * when direct printing is set up, and to the browser print dialog otherwise
 * (also when a direct print fails, so the cashier is never left without a way
 * to print).
 */
export function usePrintBlock<T extends HTMLElement = HTMLDivElement>() {
  const t = useTranslations('printer');
  const printer = useReceiptPrinter();
  const ref = useRef<T>(null);
  const running = useRef(false);
  const [printing, setPrinting] = useState(false);
  const { print: send } = printer;

  function describe(err: unknown): string | undefined {
    const e = err as { name?: string; message?: string };
    // Windows keeps USB printers behind its own driver; Chrome then refuses access.
    if (e?.name === 'SecurityError' || /access denied/i.test(e?.message ?? '')) {
      return t('accessDenied');
    }
    return e?.message;
  }

  const print = useCallback(
    async (options: PrintOptions = {}): Promise<PrintOutcome> => {
      if (running.current) return 'failed';
      running.current = true;
      setPrinting(true);
      try {
        const manual = options.fallbackToDialog ?? true;
        // Direct printing is on but this till has no printer yet: a Print click
        // is a user gesture, so ask for the printer right here (the browser's
        // own chooser) instead of silently opening the print window.
        if (manual && printer.config.enabled && !printer.unsupported && !printer.link) {
          try {
            const picked = await printer.connect();
            if (picked) {
              if (printer.config.connection !== 'AGENT') {
                toast.success(t('connected'), picked.label);
              }
            } else {
              toast.warning(
                t(printer.config.connection === 'AGENT' ? 'agentMissing' : 'notChosen'),
                t('fallbackNote'),
              );
            }
          } catch (err) {
            toast.error(t('failed'), describe(err));
          }
        } else if (manual && printer.config.enabled && printer.unsupported) {
          // Say WHY the print window is about to open instead of the printer.
          toast.warning(
            t(printer.unsupported === 'insecure' ? 'insecureTitle' : 'browserTitle'),
            t('fallbackNote'),
          );
        }
        const outcome = await send(ref.current, options, (err) =>
          toast.error(t('failed'), describe(err)),
        );
        if (outcome === 'direct') toast.success(t('printed'));
        if (outcome === 'failed' && (options.fallbackToDialog ?? true)) {
          printWithDialog(ref.current, printer.config.paperWidthMm);
          return 'dialog';
        }
        return outcome;
      } finally {
        running.current = false;
        setPrinting(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `describe` only reads `t`
    [send, t, printer.config, printer.unsupported, printer.link, printer.connect],
  );

  return { ref, print, printing, printer };
}
