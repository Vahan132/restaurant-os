import * as ExcelJS from 'exceljs';
import { readMenuFile } from './menu-file.reader';
import { MenuSheetError } from './menu-sheet';

describe('readMenuFile (MENU-UPLOAD-1)', () => {
  it('reads the "Menu" sheet of a workbook, numbers and formulas included', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Notes').addRow(['ignore me']);
    const ws = wb.addWorksheet('menu');
    ws.addRow(['Category', 'Name', 'Price']);
    ws.addRow(['Ըմպելիքներ', 'Լիմոնադ', 1200]);
    ws.addRow([]);
    ws.addRow([
      'Drinks',
      { richText: [{ text: 'Ice ' }, { text: 'tea' }] },
      { formula: '400*2', result: 800 },
    ]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const rows = await readMenuFile(buf, 'menu.xlsx');
    expect(rows).toEqual([
      { line: 1, cells: ['Category', 'Name', 'Price'] },
      { line: 2, cells: ['Ըմպելիքներ', 'Լիմոնադ', '1200'] },
      { line: 4, cells: ['Drinks', 'Ice tea', '800'] },
    ]);
  });

  it('reads CSV and rejects old .xls', async () => {
    expect(await readMenuFile(Buffer.from('name,price\nTea,800'), 'm.csv')).toHaveLength(2);
    await expect(readMenuFile(Buffer.from('x'), 'm.xls')).rejects.toBeInstanceOf(MenuSheetError);
  });
});
