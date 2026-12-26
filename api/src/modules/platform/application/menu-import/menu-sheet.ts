/**
 * MENU-UPLOAD-1 — parse an uploaded menu price list (CSV or XLSX rows) into typed
 * rows. Pure: no framework, no Prisma. The XLSX reader turns a workbook into the
 * same `RawSheetRow[]` shape the CSV splitter produces, so both formats share one
 * header mapping and one set of row checks.
 *
 * Headers are matched loosely: case, spaces, `_`, `-` and brackets are ignored,
 * and Armenian / Russian / English names are accepted (see HEADER_ALIASES).
 */

export interface RawSheetRow {
  /** 1-based line (CSV) or row number (XLSX) in the source file. */
  line: number;
  cells: string[];
}

export type MenuColumn =
  | 'code'
  | 'category'
  | 'name'
  | 'price'
  | 'description'
  | 'nameHy'
  | 'nameRu'
  | 'nameEn'
  | 'descriptionHy'
  | 'descriptionRu'
  | 'descriptionEn'
  | 'station'
  | 'prepTime'
  | 'adgCode';

/** Normalized header → column. Keys are already passed through `normalizeHeader`. */
const HEADER_ALIASES: Record<MenuColumn, string[]> = {
  code: ['code', 'itemcode', 'sku', 'կոդ', 'код', 'артикул'],
  category: ['category', 'categoryname', 'group', 'կատեգորիա', 'խումբ', 'категория', 'группа'],
  name: [
    'name',
    'itemname',
    'dish',
    'title',
    'անվանում',
    'անուն',
    'название',
    'наименование',
    'блюдо',
  ],
  price: ['price', 'priceamd', 'cost', 'գին', 'цена', 'стоимость'],
  description: ['description', 'նկարագրություն', 'описание'],
  nameHy: ['namehy', 'nameam', 'namearm', 'անվանումհայ'],
  nameRu: ['nameru', 'названиеru'],
  nameEn: ['nameen'],
  descriptionHy: ['descriptionhy', 'descriptionam'],
  descriptionRu: ['descriptionru'],
  descriptionEn: ['descriptionen'],
  station: ['station', 'prepstation', 'preparationstation', 'կայան', 'станция', 'цех'],
  prepTime: [
    'preptime',
    'preptimeminutes',
    'preptimemin',
    'պատրաստմանժամանակ',
    'времяприготовления',
  ],
  adgCode: ['adgcode', 'adg', 'atgcode', 'atg', 'ադգ', 'ադգկոդ'],
};

export const PREP_STATIONS = ['KITCHEN', 'BAR', 'DESSERT', 'OTHER'] as const;
export type PrepStation = (typeof PREP_STATIONS)[number];

export interface RowMessage {
  code: string;
  field?: string;
  detail: string;
}

/** One data row after header mapping and cell checks. Blank optional cells are null. */
export interface ParsedMenuRow {
  line: number;
  code: string | null;
  category: string | null;
  name: string;
  /** Integer minor units, or null when the price cell is invalid (then `errors` says why). */
  priceAmount: number | null;
  description: string | null;
  nameHy: string | null;
  nameRu: string | null;
  nameEn: string | null;
  descriptionHy: string | null;
  descriptionRu: string | null;
  descriptionEn: string | null;
  station: PrepStation | null;
  prepTimeMinutes: number | null;
  adgCode: string | null;
  errors: RowMessage[];
}

export class MenuSheetError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/** Lowercase and drop everything that is not a letter or a digit (any script). */
export function normalizeHeader(raw: string): string {
  return (raw ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

const ALIAS_LOOKUP: Map<string, MenuColumn> = (() => {
  const m = new Map<string, MenuColumn>();
  for (const [col, aliases] of Object.entries(HEADER_ALIASES) as [MenuColumn, string[]][]) {
    m.set(normalizeHeader(col), col);
    for (const a of aliases) m.set(normalizeHeader(a), col);
  }
  return m;
})();

/**
 * Currencies whose menu prices are whole units. Node/ICU builds disagree about
 * AMD (some report 2 digits), but the platform stores AMD prices as whole drams
 * (seed data, restaurant admin), so it is pinned here.
 */
const FIXED_DECIMALS: Record<string, number> = { AMD: 0 };

export function currencyDecimals(currency: string): number {
  const fixed = FIXED_DECIMALS[currency.toUpperCase()];
  if (fixed !== undefined) return fixed;
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/**
 * Parse a price in MAJOR units ("1 500", "1,500", "1500.50", "1500 ֏") into integer
 * minor units. Returns null when it is not a non-negative number.
 */
export function parsePriceToMinor(raw: string, decimals: number): number | null {
  let t = (raw ?? '').trim();
  if (t === '') return null;
  t = t.replace(/[^0-9.,-]/g, '');
  if (t.startsWith('-') || !/\d/.test(t)) return null;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // Both present: the later one is the decimal separator.
    const dec = lastDot > lastComma ? '.' : ',';
    const thou = dec === '.' ? ',' : '.';
    t = t.split(thou).join('').replace(dec, '.');
  } else if (lastComma >= 0) {
    // Only commas: thousands when grouped by 3 ("1,500" / "12,500,000"), else decimal.
    t = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if (lastDot >= 0 && /^\d{1,3}(\.\d{3}){2,}$/.test(t)) {
    t = t.replace(/\./g, ''); // "1.500.000"
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const value = Number(t);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 10 ** decimals);
}

/** Split CSV text into rows. Detects `,` / `;` / tab from the header line. */
export function splitCsv(text: string): RawSheetRow[] {
  let src = text ?? '';
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const firstLine = src.split('\n', 1)[0] ?? '';
  const delimiter = [';', '\t', ','].reduce(
    (best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best),
    ',',
  );

  const out: RawSheetRow[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStart = 1;

  const endRow = () => {
    cells.push(field);
    if (cells.some((c) => c.trim() !== '')) out.push({ line: rowStart, cells });
    cells = [];
    field = '';
  };

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (c === '\n') line++;
        field += c;
      }
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === delimiter) {
      cells.push(field);
      field = '';
    } else if (c === '\n') {
      endRow();
      line++;
      rowStart = line;
    } else if (c !== '\r') field += c;
  }
  if (field !== '' || cells.length > 0) endRow();
  return out;
}

/**
 * Map raw rows (header first) to typed rows. Throws MenuSheetError when the file
 * is empty or lacks the `name` / `price` columns. `category` is required per row
 * only for items that do not exist yet; the use case checks that.
 */
export function parseMenuRows(raw: RawSheetRow[], currency: string): ParsedMenuRow[] {
  if (raw.length === 0) throw new MenuSheetError('The file is empty.');
  const [header, ...data] = raw;

  const index = new Map<MenuColumn, number>();
  header.cells.forEach((h, i) => {
    const col = ALIAS_LOOKUP.get(normalizeHeader(h));
    if (col && !index.has(col)) index.set(col, i);
  });
  const missing = (['name', 'price'] as const).filter((c) => !index.has(c));
  if (missing.length > 0) {
    throw new MenuSheetError(
      `Missing required column(s): ${missing.join(', ')}. The first row must be the header.`,
    );
  }

  const decimals = currencyDecimals(currency);

  return data.map((r) => {
    const get = (col: MenuColumn): string | null => {
      const i = index.get(col);
      if (i === undefined) return null;
      const v = (r.cells[i] ?? '').trim();
      return v === '' ? null : v;
    };
    const errors: RowMessage[] = [];

    const name = get('name') ?? '';
    if (!name) errors.push({ code: 'NAME_REQUIRED', field: 'name', detail: 'Name is empty.' });
    if (name.length > 200) {
      errors.push({ code: 'NAME_TOO_LONG', field: 'name', detail: 'Name is over 200 characters.' });
    }

    const priceRaw = get('price');
    let priceAmount: number | null = null;
    if (priceRaw === null) {
      errors.push({ code: 'PRICE_REQUIRED', field: 'price', detail: 'Price is empty.' });
    } else {
      priceAmount = parsePriceToMinor(priceRaw, decimals);
      if (priceAmount === null) {
        errors.push({
          code: 'PRICE_INVALID',
          field: 'price',
          detail: `"${priceRaw}" is not a valid price (use a number like 2500 or 2500.50).`,
        });
      }
    }

    const stationRaw = get('station');
    let station: PrepStation | null = null;
    if (stationRaw) {
      const s = stationRaw.toUpperCase();
      if ((PREP_STATIONS as readonly string[]).includes(s)) station = s as PrepStation;
      else {
        errors.push({
          code: 'STATION_INVALID',
          field: 'station',
          detail: `Station must be one of ${PREP_STATIONS.join(', ')}.`,
        });
      }
    }

    const prepRaw = get('prepTime');
    let prepTimeMinutes: number | null = null;
    if (prepRaw) {
      const n = Number(prepRaw.replace(',', '.'));
      if (Number.isInteger(n) && n >= 0 && n <= 1440) prepTimeMinutes = n;
      else {
        errors.push({
          code: 'PREP_TIME_INVALID',
          field: 'prepTime',
          detail: 'Prep time must be whole minutes between 0 and 1440.',
        });
      }
    }

    const code = get('code');
    if (code && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(code)) {
      errors.push({
        code: 'CODE_INVALID',
        field: 'code',
        detail: 'Code may use only lowercase latin letters, digits and "-" (max 80).',
      });
    }

    return {
      line: r.line,
      code,
      category: get('category'),
      name,
      priceAmount,
      description: get('description'),
      nameHy: get('nameHy'),
      nameRu: get('nameRu'),
      nameEn: get('nameEn'),
      descriptionHy: get('descriptionHy'),
      descriptionRu: get('descriptionRu'),
      descriptionEn: get('descriptionEn'),
      station,
      prepTimeMinutes,
      adgCode: get('adgCode'),
      errors,
    };
  });
}
