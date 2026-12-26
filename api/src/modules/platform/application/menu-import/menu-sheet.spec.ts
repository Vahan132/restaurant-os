import { MenuSheetError, parseMenuRows, parsePriceToMinor, splitCsv } from './menu-sheet';

describe('menu-sheet (MENU-UPLOAD-1)', () => {
  it('parses prices in major units', () => {
    expect(parsePriceToMinor('2500', 0)).toBe(2500);
    expect(parsePriceToMinor('1 500 ֏', 0)).toBe(1500);
    expect(parsePriceToMinor('1,500', 0)).toBe(1500);
    expect(parsePriceToMinor('12,500,000', 0)).toBe(12500000);
    expect(parsePriceToMinor('19,99', 2)).toBe(1999);
    expect(parsePriceToMinor('1.234,50', 2)).toBe(123450);
    expect(parsePriceToMinor('1,234.50', 2)).toBe(123450);
    expect(parsePriceToMinor('-5', 0)).toBeNull();
    expect(parsePriceToMinor('abc', 0)).toBeNull();
  });

  it('splits ; separated CSV with quotes and a BOM', () => {
    const rows = splitCsv('﻿name;price\n"Salad; big";2500\n\nTea;800\n');
    expect(rows).toEqual([
      { line: 1, cells: ['name', 'price'] },
      { line: 2, cells: ['Salad; big', '2500'] },
      { line: 4, cells: ['Tea', '800'] },
    ]);
  });

  it('maps Armenian / Russian headers and validates cells', () => {
    const rows = parseMenuRows(
      [
        { line: 1, cells: ['Կատեգորիա', 'Անվանում', 'Цена', 'Station', 'Prep time'] },
        { line: 2, cells: ['Աղցաններ', 'Կեսար', '2800', 'kitchen', '10'] },
        { line: 3, cells: ['Աղցաններ', '', 'x', 'GRILL', '1.5'] },
      ],
      'AMD',
    );
    expect(rows[0]).toMatchObject({
      category: 'Աղցաններ',
      name: 'Կեսար',
      priceAmount: 2800,
      station: 'KITCHEN',
      prepTimeMinutes: 10,
      errors: [],
    });
    expect(rows[1].errors.map((e) => e.code)).toEqual([
      'NAME_REQUIRED',
      'PRICE_INVALID',
      'STATION_INVALID',
      'PREP_TIME_INVALID',
    ]);
  });

  it('requires name and price columns', () => {
    expect(() => parseMenuRows([{ line: 1, cells: ['category', 'name'] }], 'AMD')).toThrow(
      MenuSheetError,
    );
  });
});
