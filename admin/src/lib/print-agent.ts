/**
 * PRINT-2 — client for the ArtRestOS print agent on THIS computer (the small
 * Windows program a till installs; see api/windows/artrestos-print-agent.ps1). Admin only reads
 * its state and picks the printer; printing itself is done by the POS
 * (pos/src/lib/printer/agent.ts — keep the two in step).
 */

export const AGENT_URL = 'http://127.0.0.1:17777';

export const AGENT_INSTALL_COMMAND =
  '[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; ' +
  'irm https://raw.githubusercontent.com/Vahan132/restaurant-os-hub/main/install-print-agent.ps1 | iex';

/** Public page with the installer files (double-click install-print-agent.bat). */
export const AGENT_DOWNLOAD_URL = 'https://github.com/Vahan132/restaurant-os-hub#readme';
/** The installer script itself, for whoever wants to read or save it. */
export const AGENT_INSTALLER_URL =
  'https://raw.githubusercontent.com/Vahan132/restaurant-os-hub/main/install-print-agent.ps1';

export interface AgentStatus {
  version: string;
  printers: { name: string; isDefault: boolean }[];
  /** The printer receipts go to: the chosen one, else the Windows default. */
  printer: string;
  mode: 'raw' | 'driver';
}

async function call(path: string, init: RequestInit, timeoutMs: number): Promise<AgentStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${AGENT_URL}${path}`, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => null)) as (AgentStatus & { error?: string }) | null;
    if (!res.ok || !json) throw new Error(json?.error || `Print agent error ${res.status}`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** The agent's state, or null when it is not installed / running on this computer. */
export async function agentStatus(): Promise<AgentStatus | null> {
  try {
    return await call('/status', { method: 'GET' }, 1500);
  } catch {
    return null;
  }
}

/** Choose the Windows printer receipts go to on this computer. */
export function agentChoosePrinter(name: string): Promise<AgentStatus> {
  return call(
    '/printer',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    },
    4000,
  );
}
