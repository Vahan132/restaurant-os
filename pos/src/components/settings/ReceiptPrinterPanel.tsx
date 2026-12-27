'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from '@/lib/toast';
import {
  AGENT_INSTALL_COMMAND,
  agentChoose,
  agentStatus,
  type AgentMode,
  type AgentStatus,
} from '@/lib/printer/agent';
import { useReceiptPrinter } from '@/lib/printer/useReceiptPrinter';

/**
 * PRINT-1 — "Printer" button + dialog. Shown only when direct printing is
 * enabled in admin settings. This is where a till connects ITS printer: the
 * browser only hands a USB / serial device to the page after the cashier picks
 * it once in the browser's own chooser.
 */
export function ReceiptPrinterButton() {
  const t = useTranslations('printer');
  const printer = useReceiptPrinter();
  const [open, setOpen] = useState(false);

  if (!printer.config.enabled) return null;

  return (
    <>
      <button
        type="button"
        data-testid="printer-button"
        onClick={() => setOpen(true)}
        className="min-h-tap select-none rounded-xl border border-gray-300 bg-white px-3 text-base font-semibold text-gray-700 active:scale-95 sm:px-5"
      >
        <span
          aria-hidden
          className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${printer.ready ? 'bg-green-500' : 'bg-amber-500'}`}
        />
        {t('button')}
      </button>
      {open ? <ReceiptPrinterDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ReceiptPrinterDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('printer');
  const { config, unsupported, link, ready, connect, forget, print } = useReceiptPrinter();
  const [busy, setBusy] = useState(false);

  function describe(err: unknown): string {
    const e = err as { name?: string; message?: string };
    // Windows keeps USB printers behind its own driver; Chrome then reports
    // SecurityError / "Access denied" on claimInterface.
    if (e?.name === 'SecurityError' || /access denied/i.test(e?.message ?? '')) {
      return t('accessDenied');
    }
    return e?.message || t('failed');
  }

  async function onConnect() {
    if (busy) return;
    setBusy(true);
    try {
      const picked = await connect();
      if (picked) toast.success(t('connected'), picked.label);
    } catch (err) {
      toast.error(t('failed'), describe(err));
    } finally {
      setBusy(false);
    }
  }

  async function onTest() {
    if (busy) return;
    setBusy(true);
    try {
      const slip = document.createElement('div');
      slip.className = 'font-mono text-sm';
      slip.style.textAlign = 'center';
      for (const [text, bold] of [
        [t('testTitle'), true],
        ['Փորձնական տպում · Тестовая печать', false],
        [new Date().toLocaleString(), false],
        ['--------------------------------', false],
        [t('testOk'), false],
      ] as const) {
        const p = document.createElement('p');
        p.textContent = text;
        if (bold) p.style.fontWeight = '700';
        slip.appendChild(p);
      }
      const outcome = await print(slip, { fallbackToDialog: false }, (err) =>
        toast.error(t('failed'), describe(err)),
      );
      if (outcome === 'direct') toast.success(t('testSent'));
    } finally {
      setBusy(false);
    }
  }

  async function onForget() {
    if (busy) return;
    setBusy(true);
    try {
      await forget();
    } finally {
      setBusy(false);
    }
  }

  const btn =
    'min-h-tap w-full select-none rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-800 active:scale-95 disabled:opacity-50';
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">{t('title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-gray-400"
            aria-label={t('close')}
          >
            ×
          </button>
        </div>

        <p className="mb-3 text-sm text-gray-500">
          {t('summary', {
            connection:
              config.connection === 'USB'
                ? 'USB'
                : config.connection === 'AGENT'
                  ? t('agent')
                  : t('serial'),
            mm: config.paperWidthMm,
          })}
        </p>

        {config.connection === 'AGENT' ? (
          <AgentSection busy={busy} onTest={() => void onTest()} />
        ) : unsupported === 'insecure' ? (
          <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-semibold">{t('insecureTitle')}</p>
            <p>{t('insecureBody')}</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                {t('insecureStep1')}{' '}
                <code className="break-all rounded bg-white px-1">
                  chrome://flags/#unsafely-treat-insecure-origin-as-secure
                </code>
              </li>
              <li>
                {t('insecureStep2')}{' '}
                <code className="break-all rounded bg-white px-1">{origin}</code>
              </li>
              <li>{t('insecureStep3')}</li>
            </ol>
            <p>{t('fallbackNote')}</p>
          </div>
        ) : unsupported === 'browser' ? (
          <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-semibold">{t('browserTitle')}</p>
            <p>{t('browserBody')}</p>
            <p>{t('fallbackNote')}</p>
          </div>
        ) : (
          <>
            <p
              data-testid="printer-status"
              className={`mb-3 rounded-lg px-3 py-2 text-sm font-semibold ${
                ready ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {ready && link ? t('statusConnected', { name: link.label }) : t('statusNone')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => void onConnect()}
              >
                {ready ? t('change') : t('connect')}
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy || !ready}
                onClick={() => void onTest()}
              >
                {busy ? t('working') : t('test')}
              </button>
              {ready ? (
                <button
                  type="button"
                  className={btn}
                  disabled={busy}
                  onClick={() => void onForget()}
                >
                  {t('forget')}
                </button>
              ) : null}
            </div>
            <p className="mt-3 text-xs text-gray-400">
              {config.connection === 'USB' ? t('usbHint') : t('serialHint')}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * PRINT-2 — the Windows print agent on this till: is it running, which Windows
 * printer does it use, and in which mode. The choice is stored by the agent, so
 * it holds for every address this till opens the POS from (cloud or hub).
 */
function AgentSection({ busy, onTest }: { busy: boolean; onTest: () => void }) {
  const t = useTranslations('printer');
  const { refresh } = useReceiptPrinter();
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setStatus(await agentStatus());
    await refresh();
    setLoading(false);
  }, [refresh]);

  useEffect(() => {
    void load();
  }, [load]);

  async function choose(choice: { name?: string; mode?: AgentMode }) {
    if (saving) return;
    setSaving(true);
    try {
      setStatus(await agentChoose(choice));
      await refresh();
    } catch (err) {
      toast.error(t('failed'), (err as { message?: string })?.message);
    } finally {
      setSaving(false);
    }
  }

  const btn =
    'min-h-tap w-full select-none rounded-xl border border-gray-300 bg-white px-4 text-base font-semibold text-gray-800 active:scale-95 disabled:opacity-50';
  const select =
    'h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-gray-900 disabled:opacity-50';

  if (loading) {
    return <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-600">{t('working')}</p>;
  }

  if (!status) {
    return (
      <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <p className="font-semibold" data-testid="agent-missing">
          {t('agentMissing')}
        </p>
        <p>{t('agentInstall')}</p>
        <code className="block break-all rounded bg-white px-2 py-1 text-xs">
          {AGENT_INSTALL_COMMAND}
        </code>
        <p>{t('fallbackNote')}</p>
        <button type="button" className={btn} onClick={() => void load()}>
          {t('agentRetry')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p
        data-testid="printer-status"
        className={`rounded-lg px-3 py-2 text-sm font-semibold ${
          status.printer ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'
        }`}
      >
        {status.printer ? t('statusConnected', { name: status.printer }) : t('agentNoPrinters')}
        <span className="ml-2 font-normal opacity-70">
          {t('agentVersion', { version: status.version })}
        </span>
      </p>

      <label className="block text-sm font-medium text-gray-700">
        {t('agentPrinter')}
        <select
          data-testid="agent-printer"
          className={`${select} mt-1`}
          value={status.printer}
          disabled={saving || status.printers.length === 0}
          onChange={(e) => void choose({ name: e.target.value })}
        >
          {status.printers.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
              {p.isDefault ? ` (${t('agentDefault')})` : ''}
            </option>
          ))}
        </select>
      </label>

      <label className="block text-sm font-medium text-gray-700">
        {t('agentMode')}
        <select
          data-testid="agent-mode"
          className={`${select} mt-1`}
          value={status.mode}
          disabled={saving}
          onChange={(e) => void choose({ mode: e.target.value === 'driver' ? 'driver' : 'raw' })}
        >
          <option value="raw">{t('agentModeRaw')}</option>
          <option value="driver">{t('agentModeDriver')}</option>
        </select>
      </label>
      <p className="text-xs text-gray-400">{t('agentModeHint')}</p>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className={btn}
          disabled={busy || saving || !status.printer}
          onClick={onTest}
        >
          {busy ? t('working') : t('test')}
        </button>
        <button type="button" className={btn} disabled={saving} onClick={() => void load()}>
          {t('agentRetry')}
        </button>
      </div>
    </div>
  );
}
