import { BranchMenuSnapshot, planBranchImport } from './menu-import.planner';
import { ParsedMenuRow } from './menu-sheet';

function row(line: number, p: Partial<ParsedMenuRow>): ParsedMenuRow {
  return {
    line,
    code: null,
    category: null,
    name: '',
    priceAmount: 0,
    description: null,
    nameHy: null,
    nameRu: null,
    nameEn: null,
    descriptionHy: null,
    descriptionRu: null,
    descriptionEn: null,
    station: null,
    prepTimeMinutes: null,
    adgCode: null,
    errors: [],
    ...p,
  };
}

const item = (p: Partial<BranchMenuSnapshot['items'][number]>) => ({
  id: 'i1',
  code: 'caesar',
  categoryId: 'c1',
  name: 'Caesar',
  description: null,
  nameHy: null,
  nameRu: null,
  nameEn: null,
  descriptionHy: null,
  descriptionRu: null,
  descriptionEn: null,
  priceAmount: 2500,
  preparationStation: 'KITCHEN' as const,
  prepTimeMinutes: null,
  adgCode: null,
  ...p,
});

function snapshot(): BranchMenuSnapshot {
  return {
    categories: [{ id: 'c1', code: 'salads', name: 'Salads', displayOrder: 0 }],
    items: [item({}), item({ id: 'i2', code: 'tea', name: 'Tea', priceAmount: 800 })],
    usedCategoryCodes: new Set(['salads']),
    usedItemCodes: new Set(['caesar', 'tea', 'old-item']),
  };
}

describe('planBranchImport (MENU-UPLOAD-1)', () => {
  it('updates prices by name, keeps unchanged rows, creates new items and categories', () => {
    const plan = planBranchImport(
      [
        row(2, { name: 'caesar', priceAmount: 2800 }),
        row(3, { name: 'Tea', priceAmount: 800 }),
        row(4, { name: 'Lemonade', category: 'Drinks', priceAmount: 1200, nameEn: 'Lemonade' }),
      ],
      snapshot(),
      'OVERWRITE',
    );
    expect(plan.rows.map((r) => r.action)).toEqual(['UPDATE', 'UNCHANGED', 'CREATE']);
    expect(plan.rows[0]).toMatchObject({
      previousPriceAmount: 2500,
      changes: ['price'],
      category: 'Salads',
    });
    // Matched by name: the stored spelling is not "renamed" to the file's casing.
    expect(plan.updates).toEqual([{ id: 'i1', fields: { priceAmount: 2800 } }]);
    expect(plan.newCategories).toEqual([{ code: 'drinks', name: 'Drinks', displayOrder: 1 }]);
    expect(plan.creates).toEqual([
      {
        code: 'lemonade',
        category: { newCode: 'drinks' },
        fields: { name: 'Lemonade', priceAmount: 1200, nameEn: 'Lemonade' },
      },
    ]);
    expect(plan.summary).toMatchObject({ toCreate: 1, toUpdate: 1, unchanged: 1, errors: 0 });
  });

  it('SKIP leaves existing items and does not create a category for them', () => {
    const plan = planBranchImport(
      [row(2, { name: 'Caesar', category: 'New cat', priceAmount: 9999 })],
      snapshot(),
      'SKIP',
    );
    expect(plan.rows[0].action).toBe('SKIP');
    expect(plan.updates).toEqual([]);
    expect(plan.newCategories).toEqual([]);
  });

  it('flags duplicates, missing categories, deleted codes and ambiguous names', () => {
    const snap = snapshot();
    snap.items.push(item({ id: 'i3', code: 'tea-2', name: 'tea' }));
    const plan = planBranchImport(
      [
        row(2, { name: 'Caesar', priceAmount: 1 }),
        row(3, { name: 'CAESAR', priceAmount: 2 }),
        row(4, { name: 'Brand new', priceAmount: 5 }),
        row(5, { code: 'old-item', name: 'Old', category: 'Salads', priceAmount: 5 }),
        row(6, { name: 'Tea', priceAmount: 900 }),
      ],
      snap,
      'OVERWRITE',
    );
    expect(plan.rows.map((r) => r.messages[0]?.code ?? r.action)).toEqual([
      'UPDATE',
      'DUPLICATE_ROW',
      'CATEGORY_REQUIRED',
      'CODE_TAKEN',
      'AMBIGUOUS_NAME',
    ]);
    expect(plan.summary.errors).toBe(4);
  });

  it('matches by code, renames and moves category; gives Armenian names a unique code', () => {
    const plan = planBranchImport(
      [
        row(2, { code: 'caesar', name: 'Caesar XL', category: 'Salads', priceAmount: 2500 }),
        row(3, { name: 'Կեսար', category: 'Աղցաններ', priceAmount: 2000 }),
        row(4, { name: 'Թեյ', category: 'Աղցաններ', priceAmount: 500 }),
      ],
      snapshot(),
      'OVERWRITE',
    );
    expect(plan.rows[0]).toMatchObject({ action: 'UPDATE', changes: ['name'] });
    expect(plan.creates.map((c) => c.code)).toEqual(['item', 'item-2']);
    expect(plan.newCategories.map((c) => c.code)).toEqual(['category']);
  });
});
