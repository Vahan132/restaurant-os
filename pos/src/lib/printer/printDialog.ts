/**
 * PRINT-1 — browser print dialog, sized to the receipt.
 *
 * Left alone, the browser lays the receipt out on the printer's default page
 * (often A4-length), so a roll printer feeds a long strip of blank paper. Here
 * the receipt is measured at paper width first and the page is declared exactly
 * that tall (`@page { size: <width> <height> }`), so the printout ends where
 * the receipt ends. The print CSS in globals.css removes everything else.
 */

const PX_PER_MM = 96 / 25.4;
const STYLE_ID = 'receipt-page-size';

/** Height in mm the block will take when printed at `widthMm`. */
function measureHeightMm(source: HTMLElement, widthMm: number): number {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none;';
  const clone = source.cloneNode(true) as HTMLElement;
  clone.classList.remove('hidden');
  Object.assign(clone.style, {
    display: 'block',
    position: 'static',
    boxSizing: 'border-box',
    width: `${widthMm}mm`,
    height: 'auto',
    maxHeight: 'none',
    overflow: 'visible',
    padding: '3mm',
    margin: '0',
  });
  holder.appendChild(clone);
  document.body.appendChild(holder);
  try {
    return clone.scrollHeight / PX_PER_MM;
  } finally {
    holder.remove();
  }
}

/** Open the browser print dialog for one `.receipt-print` block. */
export function printWithDialog(node: HTMLElement | null, paperWidthMm: number): void {
  const root = document.documentElement;
  root.style.setProperty('--receipt-width', `${paperWidthMm}mm`);

  document.getElementById(STYLE_ID)?.remove();
  if (node) {
    // A few mm of slack so rounding never pushes the last line onto a 2nd page.
    const heightMm = Math.ceil(measureHeightMm(node, paperWidthMm) + 4);
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `@page { size: ${paperWidthMm}mm ${heightMm}mm; margin: 0; }`;
    document.head.appendChild(style);
  }

  const cleanup = () => {
    document.getElementById(STYLE_ID)?.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}
