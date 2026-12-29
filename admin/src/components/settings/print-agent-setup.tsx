'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/form';
import { getErrorMessage } from '@/lib/api-error';
import {
  AGENT_DOWNLOAD_URL,
  AGENT_INSTALL_COMMAND,
  AGENT_INSTALLER_URL,
  agentChoosePrinter,
  agentStatus,
  type AgentStatus,
} from '@/lib/print-agent';
import { toast } from '@/stores/toast';

/**
 * PRINT-2 — the Windows print service on THIS computer: how to install it, and
 * (once it runs) which Windows printer receipts go to. Like the USB pairing
 * block, this is about the computer the page is open on, not a saved setting.
 */
export function PrintAgentSetup() {
  const t = useTranslations('settings.printer');
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setStatus(await agentStatus());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(AGENT_INSTALL_COMMAND);
      toast.success(t('agentCopied'));
    } catch {
      // Clipboard is blocked on plain-http addresses (the hub): select it by hand.
      toast.error(t('agentCopyFailed'));
    }
  };

  const choose = async (name: string) => {
    setSaving(true);
    try {
      setStatus(await agentChoosePrinter(name));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-md bg-gray-50 p-3">
      <p className="text-sm font-medium text-gray-900">{t('agentTitle')}</p>
      <p className="mt-0.5 text-xs text-gray-500">{t('agentHint')}</p>
      <code className="mt-2 block break-all rounded bg-white px-2 py-1 text-xs text-gray-800 ring-1 ring-gray-200">
        {AGENT_INSTALL_COMMAND}
      </code>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Button size="sm" variant="secondary" onClick={copyCommand}>
          {t('agentCopy')}
        </Button>
        <a
          href={AGENT_INSTALLER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-700 underline"
        >
          {t('agentInstallerLink')}
        </a>
        <a
          href={AGENT_DOWNLOAD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-700 underline"
        >
          {t('agentDownloadLink')}
        </a>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          data-testid="print-agent-status"
          className={`text-sm font-medium ${status ? 'text-green-700' : 'text-gray-600'}`}
        >
          {loading
            ? t('agentChecking')
            : status
              ? t('agentRunning', { version: status.version })
              : t('agentNotRunning')}
        </span>
        <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
          {t('agentCheck')}
        </Button>
      </div>

      {status ? (
        status.printers.length > 0 ? (
          <label className="mt-2 block text-sm text-gray-700">
            {t('agentPrinter')}
            <select
              className={`${inputClass} mt-1`}
              value={status.printer}
              disabled={saving}
              onChange={(e) => void choose(e.target.value)}
            >
              {status.printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                  {p.isDefault ? ` (${t('agentDefault')})` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="mt-2 text-sm text-amber-700">{t('agentNoPrinters')}</p>
        )
      ) : null}
    </div>
  );
}
