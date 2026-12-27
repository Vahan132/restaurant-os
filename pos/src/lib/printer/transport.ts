/**
 * PRINT-1 — byte transports to a receipt printer from the browser: WebUSB and
 * Web Serial (Chrome / Edge). The browser only exposes a device after the user
 * picks it ONCE in its own chooser (`pair`); the grant is remembered per site
 * address, so later prints reconnect silently (`findPaired`).
 *
 * A third route, AGENT (PRINT-2), hands the job to the ArtRestOS print agent
 * installed on a Windows till — see ./agent.ts.
 *
 * Both browser APIs need a secure context (https:// or localhost). A till that loads
 * the POS from the offline hub over plain http://<hub-ip> must mark that
 * address as secure in Chrome — see `secureContextHelp()`.
 */

import { agentPrint, agentPrintImage, agentStatus } from './agent';

/**
 * USB / SERIAL: the browser talks to the printer itself. AGENT (PRINT-2): the
 * ArtRestOS print agent on a Windows till prints on a Windows printer.
 */
export type PrinterConnection = 'USB' | 'SERIAL' | 'AGENT';

export interface PrinterLink {
  /** Human-readable name for the POS printer panel. */
  label: string;
  send(data: Uint8Array): Promise<void>;
  /**
   * Set when the printer wants the receipt as a picture printed through its
   * Windows driver (agent mode "driver") instead of an ESC/POS job.
   */
  sendImage?(png: Blob): Promise<void>;
  /** Drop the browser's grant so another printer can be chosen. */
  forget(): Promise<void>;
}

// ── Minimal typings (WebUSB / Web Serial are not in TypeScript's DOM lib) ────

interface UsbEndpoint {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}
interface UsbAlternate {
  alternateSetting: number;
  interfaceClass: number;
  endpoints: UsbEndpoint[];
}
interface UsbInterface {
  interfaceNumber: number;
  alternates: UsbAlternate[];
}
interface UsbDevice {
  productName?: string;
  manufacturerName?: string;
  vendorId: number;
  productId: number;
  opened: boolean;
  configuration: { interfaces: UsbInterface[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  selectAlternateInterface(n: number, alt: number): Promise<void>;
  transferOut(endpoint: number, data: Uint8Array): Promise<{ status: string }>;
}
interface Usb {
  getDevices(): Promise<UsbDevice[]>;
  requestDevice(options: { filters: { classCode?: number }[] }): Promise<UsbDevice>;
}
interface SerialPort {
  readable: unknown;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface Serial {
  getPorts(): Promise<SerialPort[]>;
  requestPort(): Promise<SerialPort>;
}

function usbApi(): Usb | undefined {
  return typeof navigator === 'undefined' ? undefined : (navigator as unknown as { usb?: Usb }).usb;
}
function serialApi(): Serial | undefined {
  return typeof navigator === 'undefined'
    ? undefined
    : (navigator as unknown as { serial?: Serial }).serial;
}

export type Unsupported = 'insecure' | 'browser';

/**
 * Why direct printing cannot run here, or null when it can.
 *  - 'insecure': the page is on plain http (e.g. the offline hub's LAN address).
 *  - 'browser': this browser has no WebUSB / Web Serial (Safari, Firefox, iOS).
 */
export function unsupportedReason(connection: PrinterConnection): Unsupported | null {
  if (typeof window === 'undefined') return 'browser';
  // The agent is reached over plain loopback HTTP: any browser, any address.
  if (connection === 'AGENT') return null;
  if (!window.isSecureContext) return 'insecure';
  return (connection === 'USB' ? usbApi() : serialApi()) ? null : 'browser';
}

const USB_PRINTER_CLASS = 7;
/** Bytes per write: small enough for every printer's USB buffer. */
const CHUNK = 4096;

// ── WebUSB ───────────────────────────────────────────────────────────────────

function usbLink(device: UsbDevice): PrinterLink {
  let endpoint: number | null = null;

  async function open(): Promise<number> {
    if (device.opened && endpoint !== null) return endpoint;
    if (!device.opened) await device.open();
    if (!device.configuration) await device.selectConfiguration(1);
    const interfaces = device.configuration?.interfaces ?? [];
    // Prefer the printer-class interface; fall back to any bulk OUT endpoint.
    const candidates = interfaces.flatMap((iface) =>
      iface.alternates.map((alt) => ({ iface, alt })),
    );
    candidates.sort(
      (a, b) =>
        Number(b.alt.interfaceClass === USB_PRINTER_CLASS) -
        Number(a.alt.interfaceClass === USB_PRINTER_CLASS),
    );
    for (const { iface, alt } of candidates) {
      const out = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
      if (!out) continue;
      await device.claimInterface(iface.interfaceNumber);
      if (alt.alternateSetting !== 0) {
        await device.selectAlternateInterface(iface.interfaceNumber, alt.alternateSetting);
      }
      endpoint = out.endpointNumber;
      return endpoint;
    }
    throw new Error('No printer output endpoint on this USB device');
  }

  async function write(data: Uint8Array): Promise<void> {
    const ep = await open();
    for (let i = 0; i < data.length; i += CHUNK) {
      const result = await device.transferOut(ep, data.subarray(i, i + CHUNK));
      if (result.status !== 'ok') throw new Error(`USB transfer ${result.status}`);
    }
  }

  return {
    label:
      [device.manufacturerName, device.productName].filter(Boolean).join(' ') ||
      `USB ${device.vendorId.toString(16)}:${device.productId.toString(16)}`,
    async send(data) {
      try {
        await write(data);
      } catch (first) {
        // Unplugged / re-plugged since the last print: reopen once and retry.
        endpoint = null;
        try {
          if (device.opened) await device.close();
        } catch {
          /* already gone */
        }
        try {
          await write(data);
        } catch {
          throw first;
        }
      }
    },
    async forget() {
      endpoint = null;
      try {
        if (device.opened) await device.close();
      } catch {
        /* ignore */
      }
      await device.forget?.();
    },
  };
}

// ── Web Serial ───────────────────────────────────────────────────────────────

function serialLink(port: SerialPort, baudRate: number): PrinterLink {
  async function write(data: Uint8Array): Promise<void> {
    if (!port.writable) await port.open({ baudRate });
    if (!port.writable) throw new Error('Serial port is not writable');
    const writer = port.writable.getWriter();
    try {
      for (let i = 0; i < data.length; i += CHUNK) {
        await writer.write(data.subarray(i, i + CHUNK));
      }
    } finally {
      writer.releaseLock();
    }
  }

  const info = port.getInfo();
  return {
    label:
      info.usbVendorId != null
        ? `Serial ${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}`
        : 'Serial port',
    async send(data) {
      try {
        await write(data);
      } catch (first) {
        try {
          await port.close();
        } catch {
          /* not open */
        }
        try {
          await write(data);
        } catch {
          throw first;
        }
      }
    },
    async forget() {
      try {
        await port.close();
      } catch {
        /* not open */
      }
      await port.forget?.();
    },
  };
}

// ── Print agent (Windows) ────────────────────────────────────────────────────

/** A link to the agent, or null when it is not running / has no printer at all. */
async function agentLink(): Promise<PrinterLink | null> {
  const status = await agentStatus();
  if (!status || !status.printer) return null;
  return {
    label: status.printer,
    send: (data) => agentPrint(data),
    sendImage: status.mode === 'driver' ? (png) => agentPrintImage(png) : undefined,
    // The printer choice lives in the agent; there is no browser grant to drop.
    forget: async () => undefined,
  };
}

// ── Public API ───────────────────────────────────────────────────────────────

/** The printer this till already granted, if any (no prompt). */
export async function findPaired(
  connection: PrinterConnection,
  baudRate: number,
): Promise<PrinterLink | null> {
  if (connection === 'AGENT') return agentLink();
  if (unsupportedReason(connection)) return null;
  if (connection === 'USB') {
    const [device] = await usbApi()!.getDevices();
    return device ? usbLink(device) : null;
  }
  const [port] = await serialApi()!.getPorts();
  return port ? serialLink(port, baudRate) : null;
}

/**
 * Show the browser's device chooser. MUST be called from a click handler.
 * Resolves null when the cashier closes the chooser without picking.
 */
export async function pair(
  connection: PrinterConnection,
  baudRate: number,
): Promise<PrinterLink | null> {
  // The agent needs no browser chooser: its printer is picked in the POS panel.
  if (connection === 'AGENT') return agentLink();
  try {
    if (connection === 'USB') {
      const device = await usbApi()!.requestDevice({ filters: [{ classCode: USB_PRINTER_CLASS }] });
      return usbLink(device);
    }
    return serialLink(await serialApi()!.requestPort(), baudRate);
  } catch (err) {
    // NotFoundError = chooser dismissed.
    if ((err as { name?: string })?.name === 'NotFoundError') return null;
    throw err;
  }
}
