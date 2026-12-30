/**
 * PRINT-2 — client for the ArtRestOS print agent, a small program installed on
 * a Windows till (api/windows/artrestos-print-agent.ps1). It listens on this computer only and
 * prints on a printer installed in Windows, so no browser chooser, driver swap
 * or secure (https) address is needed — the same call works from the cloud POS
 * and from the offline hub's http address.
 */

/** 127.0.0.1, not "localhost": browsers treat the literal address as local and trustworthy. */
export const AGENT_URL = 'http://127.0.0.1:17777';

/** One-line install command shown to whoever sets the till up. */
export const AGENT_INSTALL_COMMAND =
  '[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; ' +
  'irm https://raw.githubusercontent.com/Vahan132/restaurant-os-hub/main/install-print-agent.ps1 | iex';

export type AgentMode = 'raw' | 'driver';

export interface AgentPrinter {
  name: string;
  isDefault: boolean;
}

export interface AgentStatus {
  version: string;
  printers: AgentPrinter[];
  /** The printer receipts go to: the chosen one, else the Windows default. '' = none. */
  printer: string;
  /** False while the agent is still falling back to the Windows default printer. */
  chosen: boolean;
  mode: AgentMode;
}

async function call<T>(path: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${AGENT_URL}${path}`, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok || !json) throw new Error(json?.error || `Print agent error ${res.status}`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** The agent's state, or null when it is not installed / not running on this computer. */
export async function agentStatus(): Promise<AgentStatus | null> {
  try {
    return await call<AgentStatus>('/status', { method: 'GET' }, 1500);
  } catch {
    return null;
  }
}

/** Choose the printer and/or the print mode; both are remembered by the agent. */
export function agentChoose(choice: { name?: string; mode?: AgentMode }): Promise<AgentStatus> {
  return call<AgentStatus>(
    '/printer',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(choice),
    },
    4000,
  );
}

/** Print an ESC/POS job (mode "raw"). */
export async function agentPrint(job: Uint8Array): Promise<void> {
  await call(
    '/print',
    {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Blob([job as BlobPart], { type: 'application/octet-stream' }),
    },
    15000,
  );
}

/** Print the receipt picture through the Windows driver (mode "driver"). */
export async function agentPrintImage(png: Blob): Promise<void> {
  await call(
    '/print-image',
    { method: 'POST', headers: { 'content-type': 'image/png' }, body: png },
    20000,
  );
}
