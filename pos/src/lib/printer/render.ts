import { toCanvas } from 'html-to-image';

/**
 * PRINT-1 — render a receipt DOM block to a canvas exactly `dots` pixels wide.
 *
 * The block is cloned into an off-screen holder first, so it is captured at the
 * paper's width, fully expanded (no scroll clipping), and even when the source
 * is a print-only block that is hidden on screen.
 */
export async function renderReceiptNode(
  source: HTMLElement,
  dots: number,
): Promise<HTMLCanvasElement> {
  // Lay out at half the dot count and capture at 2×: ~14 px text becomes
  // ~3.5 mm on paper, the size of a normal thermal receipt font.
  const cssWidth = dots / 2;

  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;';

  const clone = source.cloneNode(true) as HTMLElement;
  clone.classList.remove('hidden');
  Object.assign(clone.style, {
    display: 'block',
    position: 'static',
    visibility: 'visible',
    boxSizing: 'border-box',
    width: `${cssWidth}px`,
    maxHeight: 'none',
    height: 'auto',
    overflow: 'visible',
    padding: '4px 2px',
    margin: '0',
    background: '#ffffff',
    color: '#000000',
  });
  holder.appendChild(clone);
  document.body.appendChild(holder);

  try {
    return await toCanvas(clone, {
      width: cssWidth,
      height: clone.scrollHeight,
      pixelRatio: 2,
      canvasWidth: cssWidth,
      canvasHeight: clone.scrollHeight,
      backgroundColor: '#ffffff',
      // Receipts use the system monospace font; skipping web-font embedding
      // keeps printing fast and independent of the network.
      skipFonts: true,
    });
  } finally {
    holder.remove();
  }
}
