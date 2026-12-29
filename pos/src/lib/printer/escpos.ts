/**
 * PRINT-1 — ESC/POS encoding for thermal receipt printers.
 *
 * Receipts are sent as a RASTER IMAGE (GS v 0), never as text: most thermal
 * printers ship without an Armenian code page, and an image prints any script
 * exactly as the POS renders it.
 */

/** Printable dots per line (203 dpi heads): 80 mm paper → 576, 58 mm → 384. */
export function dotsForPaperWidth(paperWidthMm: number): number {
  return paperWidthMm <= 58 ? 384 : 576;
}

export interface EncodeOptions {
  /** Cut the paper after the receipt (printers with a cutter). */
  cut: boolean;
  /** Kick the cash drawer wired to the printer's RJ11 port. */
  openDrawer: boolean;
}

/** Luminance below this prints black. Slightly above mid-grey keeps thin text solid. */
const BLACK_THRESHOLD = 160;
/** Rows per GS v 0 command — small bands keep cheap printers' buffers from overflowing. */
const BAND_ROWS = 128;

const ESC = 0x1b;
const GS = 0x1d;

/** Convert a canvas to packed 1-bit rows, dropping blank rows at the bottom. */
function toMonochrome(canvas: HTMLCanvasElement): {
  bits: Uint8Array;
  widthBytes: number;
  height: number;
} {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const { width, height } = canvas;
  const widthBytes = Math.ceil(width / 8);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const bits = new Uint8Array(widthBytes * height);
  let lastInked = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = (pixels[i + 3] ?? 255) / 255;
      // Blend onto white so transparent pixels stay blank.
      const r = (pixels[i] ?? 255) * alpha + 255 * (1 - alpha);
      const g = (pixels[i + 1] ?? 255) * alpha + 255 * (1 - alpha);
      const b = (pixels[i + 2] ?? 255) * alpha + 255 * (1 - alpha);
      if (0.299 * r + 0.587 * g + 0.114 * b < BLACK_THRESHOLD) {
        const at = y * widthBytes + (x >> 3);
        bits[at] = (bits[at] ?? 0) | (0x80 >> (x & 7));
        lastInked = y;
      }
    }
  }
  return { bits, widthBytes, height: lastInked + 1 };
}

/** Encode a rendered receipt canvas as one ESC/POS print job. */
export function encodeReceipt(canvas: HTMLCanvasElement, options: EncodeOptions): Uint8Array {
  const { bits, widthBytes, height } = toMonochrome(canvas);
  const parts: Uint8Array[] = [];

  parts.push(Uint8Array.of(ESC, 0x40)); // initialise
  if (options.openDrawer) {
    parts.push(Uint8Array.of(ESC, 0x70, 0x00, 0x19, 0xfa)); // pulse drawer pin 2
  }
  for (let start = 0; start < height; start += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, height - start);
    // GS v 0: raster bit image, normal scale — width in bytes, height in rows.
    parts.push(
      Uint8Array.of(
        GS,
        0x76,
        0x30,
        0x00,
        widthBytes & 0xff,
        (widthBytes >> 8) & 0xff,
        rows & 0xff,
        (rows >> 8) & 0xff,
      ),
    );
    parts.push(bits.subarray(start * widthBytes, (start + rows) * widthBytes));
  }
  parts.push(Uint8Array.of(ESC, 0x64, 0x03)); // feed 3 lines so the tear bar clears the text
  if (options.cut) {
    parts.push(Uint8Array.of(GS, 0x56, 0x42, 0x00)); // feed to cutter + partial cut
  }

  const job = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    job.set(part, offset);
    offset += part.length;
  }
  return job;
}
