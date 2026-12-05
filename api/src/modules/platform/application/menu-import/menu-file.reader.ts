import * as ExcelJS from 'exceljs';
import { MenuSheetError, RawSheetRow, splitCsv } from './menu-sheet';

/** Largest file the menu upload accepts (bytes). */
export const MENU_FILE_MAX_BYTES = 5 * 1024 * 1024;
/** Most data rows one upload may carry. */
export const MENU_FILE_MAX_ROWS = 5000;

/**
 * MENU-UPLOAD-1 — read an uploaded .xlsx or .csv into raw rows. For a workbook
 * the sheet named "Menu" (any case) is used, else the first sheet.
 */
export async function readMenuFile(buffer: Buffer, fileName: string): Promise<RawSheetRow[]> {
  const lower = (fileName || '').toLowerCase();
  const isZip = buffer.length > 3 && buffer[0] === 0x50 && buffer[1] === 0x4b; // "PK"
  let rows: RawSheetRow[];
  if (lower.endsWith('.xlsx') || isZip) {
    rows = await readXlsx(buffer);
  } else if (lower.endsWith('.xls')) {
    throw new MenuSheetError('Old .xls files are not supported. Save the file as .xlsx or .csv.');
  } else {
    rows = splitCsv(buffer.toString('utf8'));
  }
  if (rows.length - 1 > MENU_FILE_MAX_ROWS) {
    throw new MenuSheetError(
      `The file has more than ${MENU_FILE_MAX_ROWS} rows. Split it into smaller files.`,
    );
  }
  return rows;
}

async function readXlsx(buffer: Buffer): Promise<RawSheetRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new MenuSheetError('The file could not be read as an Excel workbook.');
  }
  const sheet =
    wb.worksheets.find((w) => w.name.trim().toLowerCase() === 'menu') ?? wb.worksheets[0];
  if (!sheet) throw new MenuSheetError('The workbook has no sheets.');

  const out: RawSheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    const count = row.cellCount;
    for (let c = 1; c <= count; c++) cells.push(cellText(row.getCell(c).value));
    if (cells.some((v) => v.trim() !== '')) out.push({ line: rowNumber, cells });
  });
  return out;
}

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return cellText((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ('text' in v && typeof (v as { text: unknown }).text === 'string')
      return (v as { text: string }).text;
    if ('error' in v) return '';
  }
  return String(v);
}
