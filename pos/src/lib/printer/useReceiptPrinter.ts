'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useSettings } from '@/lib/useSettings';
import { dotsForPaperWidth, encodeReceipt } from './escpos';
import { printWithDialog } from './printDialog';
import { renderReceiptNode } from './render';
import {
  findPaired,
  pair,
  unsupportedReason,
  type PrinterConnection,
  type PrinterLink,
  type Unsupported,
} from './transport';

/** PRINT-1: admin-side config (Settings → Operations → Receipt printer). */
export interface ReceiptPrinterConfig {
  enabled: boolean;
  connection: PrinterConnection;
  paperWidthMm: number;
  baudRate: number;
  autoPrint: boolean;
  cutPaper: boolean;
  openDrawer: boolean;
  /** PRINT-2: after the receipt, print one small slip per menu category. */
  categorySlips: boolean;
  /** Menu category codes that get a slip; empty = every category. */
  categorySlipCodes: string[];
}

/** Not in the generated settings model until the API client is regenerated. */
interface RawPrinterSettings {
  receiptPrinterEnabled?: boolean;
  receiptPrinterConnection?: string;
  receiptPrinterPaperWidthMm?: number;
  receiptPrinterBaudRate?: number;
  receiptPrinterAutoPrint?: boolean;
  receiptPrinterCutPaper?: boolean;
  receiptPrinterOpenDrawer?: boolean;
  receiptPrinterCategorySlips?: boolean;
  receiptPrinterCategorySlipCodes?: string[];
}

function readConfig(settings: unknown): ReceiptPrinterConfig {
  const s = (settings ?? {}) as RawPrinterSettings;
  return {
    enabled: Boolean(s.receiptPrinterEnabled),
    connection:
      s.receiptPrinterConnection === 'SERIAL' || s.receiptPrinterConnection === 'AGENT'
        ? s.receiptPrinterConnection
        : 'USB',
    paperWidthMm: s.receiptPrinterPaperWidthMm === 58 ? 58 : 80,
    baudRate: s.receiptPrinterBaudRate ?? 9600,
    autoPrint: Boolean(s.receiptPrinterAutoPrint),
    cutPaper: s.receiptPrinterCutPaper ?? true,
    openDrawer: Boolean(s.receiptPrinterOpenDrawer),
    categorySlips: Boolean(s.receiptPrinterCategorySlips),
    categorySlipCodes: Array.isArray(s.receiptPrinterCategorySlipCodes)
      ? s.receiptPrinterCategorySlipCodes
      : [],
  };
}

/** One printer link per till, shared by every screen that prints. */
interface LinkState {
  /** `${connection}:${baudRate}` the current link was looked up for. */
  key: string | null;
  link: PrinterLink | null;
  set: (key: string, link: PrinterLink | null) => void;
}
const useLinkStore = create<LinkState>((set) => ({
  key: null,
  link: null,
  set: (key, link) => set({ key, link }),
}));

export type PrintOutcome = 'direct' | 'dialog' | 'failed';

export interface PrintOptions {
  /** Kick the cash drawer with this job (only if enabled in settings). */
  drawer?: boolean;
  /** When direct printing is not possible, open the browser print dialog. Default true. */
  fallbackToDialog?: boolean;
}

export function useReceiptPrinter() {
  const { data: settings } = useSettings();
  const config = useMemo(() => readConfig(settings), [settings]);
  const linkKey = `${config.connection}:${config.baudRate}`;

  const storedKey = useLinkStore((s) => s.key);
  const storedLink = useLinkStore((s) => s.link);
  const setLink = useLinkStore((s) => s.set);
  const link = storedKey === linkKey ? storedLink : null;

  // Resolved after mount: depends on the browser, never on the server render.
  const [unsupported, setUnsupported] = useState<Unsupported | null>(null);
  useEffect(() => {
    setUnsupported(config.enabled ? unsupportedReason(config.connection) : null);
  }, [config.enabled, config.connection]);

  // Reconnect silently to the printer this till already granted.
  useEffect(() => {
    if (!config.enabled || useLinkStore.getState().key === linkKey) return;
    let cancelled = false;
    findPaired(config.connection, config.baudRate)
      .then((found) => {
        if (!cancelled) setLink(linkKey, found);
      })
      .catch(() => {
        if (!cancelled) setLink(linkKey, null);
      });
    return () => {
      cancelled = true;
    };
  }, [config.enabled, config.connection, config.baudRate, linkKey, setLink]);

  const ready = config.enabled && !unsupported && link !== null;

  /** Open the browser's device chooser (call from a click). */
  const connect = useCallback(async (): Promise<PrinterLink | null> => {
    const picked = await pair(config.connection, config.baudRate);
    if (picked) setLink(linkKey, picked);
    return picked;
  }, [config.connection, config.baudRate, linkKey, setLink]);

  /** Look the printer up again (after the choice changed in the agent). */
  const refresh = useCallback(async (): Promise<PrinterLink | null> => {
    const found = await findPaired(config.connection, config.baudRate).catch(() => null);
    setLink(linkKey, found);
    return found;
  }, [config.connection, config.baudRate, linkKey, setLink]);

  const forget = useCallback(async () => {
    const current = useLinkStore.getState().link;
    setLink(linkKey, null);
    await current?.forget();
  }, [linkKey, setLink]);

  /**
   * Print a receipt block. Direct to the paired printer when possible;
   * otherwise the browser print dialog (which prints the `.receipt-print` block).
   * Throws nothing: a failed direct print resolves 'failed' with `onError` called.
   */
  const print = useCallback(
    async (
      node: HTMLElement | null,
      options: PrintOptions = {},
      onError?: (err: unknown) => void,
    ): Promise<PrintOutcome> => {
      const fallback = options.fallbackToDialog ?? true;
      const current = useLinkStore.getState();
      let activeLink = current.key === linkKey ? current.link : null;
      // The agent may have been installed or started after this page loaded.
      if (config.enabled && node && !activeLink && config.connection === 'AGENT') {
        activeLink = await refresh();
      }
      if (!config.enabled || !node || !activeLink || unsupportedReason(config.connection)) {
        if (fallback) printWithDialog(node, config.paperWidthMm);
        return fallback ? 'dialog' : 'failed';
      }
      try {
        const canvas = await renderReceiptNode(node, dotsForPaperWidth(config.paperWidthMm));
        if (activeLink.sendImage) {
          // Printed through the Windows driver: cutting is the driver's setting.
          const png = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/png'),
          );
          if (!png) throw new Error('Could not render the receipt');
          await activeLink.sendImage(png);
          return 'direct';
        }
        const job = encodeReceipt(canvas, {
          cut: config.cutPaper,
          openDrawer: config.openDrawer && Boolean(options.drawer),
        });
        await activeLink.send(job);
        return 'direct';
      } catch (err) {
        onError?.(err);
        return 'failed';
      }
    },
    [config, linkKey, refresh],
  );

  return { config, unsupported, link, ready, connect, refresh, forget, print };
}
