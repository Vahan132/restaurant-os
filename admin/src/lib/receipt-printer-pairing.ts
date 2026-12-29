/**
 * PRINT-1 — pair a receipt printer with THIS browser (WebUSB / Web Serial).
 *
 * The browser hands a USB / serial device to a site only after the user picks it
 * once in the browser's own chooser, and remembers that per site address. Admin
 * and POS are served from the same address ({slug}.artrestos.am/admin and /pos,
 * or the hub's LAN address), so a printer connected here is the one the POS on
 * this same computer prints to. Printing itself lives in the POS
 * (pos/src/lib/printer).
 */

export type PrinterConnection = 'USB' | 'SERIAL';
export type Unsupported = 'insecure' | 'browser';

interface UsbDevice {
  productName?: string;
  manufacturerName?: string;
  vendorId: number;
  productId: number;
  opened: boolean;
  close(): Promise<void>;
  forget?(): Promise<void>;
}
interface Usb {
  getDevices(): Promise<UsbDevice[]>;
  requestDevice(options: { filters: { classCode?: number }[] }): Promise<UsbDevice>;
}
interface SerialPort {
  forget?(): Promise<void>;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface Serial {
  getPorts(): Promise<SerialPort[]>;
  requestPort(): Promise<SerialPort>;
}

const usbApi = (): Usb | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as unknown as { usb?: Usb }).usb;
const serialApi = (): Serial | undefined =>
  typeof navigator === 'undefined'
    ? undefined
    : (navigator as unknown as { serial?: Serial }).serial;

const USB_PRINTER_CLASS = 7;

/** Why this browser cannot pair a printer, or null when it can. */
export function unsupportedReason(connection: PrinterConnection): Unsupported | null {
  if (typeof window === 'undefined') return 'browser';
  if (!window.isSecureContext) return 'insecure';
  return (connection === 'USB' ? usbApi() : serialApi()) ? null : 'browser';
}

function usbLabel(d: UsbDevice): string {
  return (
    [d.manufacturerName, d.productName].filter(Boolean).join(' ') ||
    `USB ${d.vendorId.toString(16)}:${d.productId.toString(16)}`
  );
}
function serialLabel(p: SerialPort): string {
  const info = p.getInfo();
  return info.usbVendorId != null
    ? `Serial ${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}`
    : 'Serial port';
}

/** Name of the printer already connected in this browser, or null. */
export async function pairedPrinterLabel(connection: PrinterConnection): Promise<string | null> {
  if (unsupportedReason(connection)) return null;
  if (connection === 'USB') {
    const [device] = await usbApi()!.getDevices();
    return device ? usbLabel(device) : null;
  }
  const [port] = await serialApi()!.getPorts();
  return port ? serialLabel(port) : null;
}

/**
 * Open the browser's device chooser — call from a click. Resolves the picked
 * printer's name, or null when the chooser was closed without a choice.
 */
export async function pairPrinter(connection: PrinterConnection): Promise<string | null> {
  try {
    if (connection === 'USB') {
      return usbLabel(
        await usbApi()!.requestDevice({ filters: [{ classCode: USB_PRINTER_CLASS }] }),
      );
    }
    return serialLabel(await serialApi()!.requestPort());
  } catch (err) {
    if ((err as { name?: string })?.name === 'NotFoundError') return null;
    throw err;
  }
}

/** Drop every printer grant of this kind in this browser. */
export async function forgetPrinters(connection: PrinterConnection): Promise<void> {
  if (unsupportedReason(connection)) return;
  if (connection === 'USB') {
    for (const device of await usbApi()!.getDevices()) {
      try {
        if (device.opened) await device.close();
      } catch {
        /* ignore */
      }
      await device.forget?.();
    }
    return;
  }
  for (const port of await serialApi()!.getPorts()) await port.forget?.();
}
