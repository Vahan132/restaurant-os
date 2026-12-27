'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from '@/lib/toast';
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

  const print = useCallback(
    async (options: PrintOptions = {}): Promise<PrintOutcome> => {
      if (running.current) return 'failed';
      running.current = true;
      setPrinting(true);
      try {
        const outcome = await send(ref.current, options, (err) =>
          toast.error(t('failed'), (err as { message?: string })?.message),
        );
        if (outcome === 'direct') toast.success(t('printed'));
        if (outcome === 'failed' && (options.fallbackToDialog ?? true)) {
          window.print();
          return 'dialog';
        }
        return outcome;
      } finally {
        running.current = false;
        setPrinting(false);
      }
    },
    [send, t],
  );

  return { ref, print, printing, printer };
}
