import { slugify } from '../../../menu/application/menu-code.util';
import { ParsedMenuRow, PrepStation, RowMessage } from './menu-sheet';

/**
 * MENU-UPLOAD-1 — work out what an uploaded price list does to ONE branch menu.
 * Pure: takes the parsed rows and a snapshot of the branch, returns per-row
 * actions plus the writes to make. Nothing here touches the database.
 *
 * Matching: a row with `code` matches the item with that code; a row without one
 * matches by name (case-insensitive). Categories match by name and are created
 * when missing. Blank optional cells leave the stored value as it is, so a file
 * with only name + price just updates prices. Modifiers, recipes, images and
 * fiscal departments are never touched.
 */

export type ConflictStrategy = 'OVERWRITE' | 'SKIP';
export type RowAction = 'CREATE' | 'UPDATE' | 'UNCHANGED' | 'SKIP' | 'ERROR';

export interface SnapshotCategory {
  id: string;
  code: string;
  name: string;
  displayOrder: number;
}

export interface SnapshotItem {
  id: string;
  code: string;
  categoryId: string;
  name: string;
  description: string | null;
  nameHy: string | null;
  nameRu: string | null;
  nameEn: string | null;
  descriptionHy: string | null;
  descriptionRu: string | null;
  descriptionEn: string | null;
  priceAmount: number;
  preparationStation: PrepStation;
  prepTimeMinutes: number | null;
  adgCode: string | null;
}

export interface BranchMenuSnapshot {
  /** Live (not deleted) categories. */
  categories: SnapshotCategory[];
  /** Live (not deleted) items. */
  items: SnapshotItem[];
  /** Every code in use, deleted rows included (the unique index covers them). */
  usedCategoryCodes: ReadonlySet<string>;
  usedItemCodes: ReadonlySet<string>;
}

/** A category by existing id, or one this import creates (by its new code). */
export type CategoryRef = { id: string } | { newCode: string };

export type ItemFields = Partial<
  Pick<
    SnapshotItem,
    | 'name'
    | 'description'
    | 'nameHy'
    | 'nameRu'
    | 'nameEn'
    | 'descriptionHy'
    | 'descriptionRu'
    | 'descriptionEn'
    | 'priceAmount'
    | 'preparationStation'
    | 'prepTimeMinutes'
    | 'adgCode'
  >
>;

export interface PlannedCreate {
  code: string;
  category: CategoryRef;
  fields: ItemFields & { name: string; priceAmount: number };
}

export interface PlannedUpdate {
  id: string;
  category?: CategoryRef;
  fields: ItemFields;
}

export interface PlannedRow {
  line: number;
  code: string | null;
  name: string;
  category: string | null;
  action: RowAction;
  priceAmount: number | null;
  previousPriceAmount: number | null;
  changes: string[];
  messages: RowMessage[];
}

export interface BranchPlan {
  rows: PlannedRow[];
  newCategories: Array<{ code: string; name: string; displayOrder: number }>;
  creates: PlannedCreate[];
  updates: PlannedUpdate[];
  summary: {
    total: number;
    toCreate: number;
    toUpdate: number;
    unchanged: number;
    skipped: number;
    errors: number;
  };
}

const key = (s: string) => s.trim().toLocaleLowerCase();

const OPTIONAL_FIELDS = [
  'description',
  'nameHy',
  'nameRu',
  'nameEn',
  'descriptionHy',
  'descriptionRu',
  'descriptionEn',
  'prepTimeMinutes',
  'adgCode',
] as const;

function uniqueCode(base: string, used: Set<string>): string {
  let candidate = base.slice(0, 80);
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base.slice(0, 74)}-${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

export function planBranchImport(
  rows: ParsedMenuRow[],
  snapshot: BranchMenuSnapshot,
  strategy: ConflictStrategy,
): BranchPlan {
  const catByName = new Map<string, SnapshotCategory>();
  for (const c of [...snapshot.categories].sort((a, b) => a.displayOrder - b.displayOrder)) {
    if (!catByName.has(key(c.name))) catByName.set(key(c.name), c);
  }
  const catById = new Map(snapshot.categories.map((c) => [c.id, c]));
  const itemByCode = new Map(snapshot.items.map((i) => [i.code, i]));
  const itemsByName = new Map<string, SnapshotItem[]>();
  for (const i of snapshot.items) {
    const k = key(i.name);
    itemsByName.set(k, [...(itemsByName.get(k) ?? []), i]);
  }

  const usedItemCodes = new Set(snapshot.usedItemCodes);
  const usedCategoryCodes = new Set(snapshot.usedCategoryCodes);
  let nextOrder = snapshot.categories.reduce((m, c) => Math.max(m, c.displayOrder), -1) + 1;
  const pendingCategories = new Map<string, { code: string; name: string; displayOrder: number }>();
  const usedNewCategoryCodes = new Set<string>();
  /** Targets already claimed by an earlier row of this file → first line. */
  const claimed = new Map<string, number>();

  const plan: BranchPlan = {
    rows: [],
    newCategories: [],
    creates: [],
    updates: [],
    summary: { total: rows.length, toCreate: 0, toUpdate: 0, unchanged: 0, skipped: 0, errors: 0 },
  };

  for (const row of rows) {
    const out: PlannedRow = {
      line: row.line,
      code: row.code,
      name: row.name,
      category: row.category,
      action: 'ERROR',
      priceAmount: row.priceAmount,
      previousPriceAmount: null,
      changes: [],
      messages: [...row.errors],
    };
    plan.rows.push(out);
    const fail = (m: RowMessage) => {
      out.messages.push(m);
      out.action = 'ERROR';
    };

    if (row.errors.length > 0) {
      plan.summary.errors += 1;
      continue;
    }

    // ── Find the existing item ────────────────────────────────────────────
    let existing: SnapshotItem | undefined;
    if (row.code) {
      existing = itemByCode.get(row.code);
      if (!existing && usedItemCodes.has(row.code)) {
        fail({
          code: 'CODE_TAKEN',
          field: 'code',
          detail: `Code "${row.code}" belongs to a deleted item. Use another code or leave it empty.`,
        });
      }
    } else {
      const matches = itemsByName.get(key(row.name)) ?? [];
      if (matches.length > 1) {
        fail({
          code: 'AMBIGUOUS_NAME',
          field: 'name',
          detail: `${matches.length} items are called "${row.name}" (codes: ${matches
            .map((m) => m.code)
            .join(', ')}). Add the code column to pick one.`,
        });
      } else existing = matches[0];
    }
    if (out.messages.length > 0) {
      plan.summary.errors += 1;
      continue;
    }

    // ── Duplicate rows in the file ────────────────────────────────────────
    const target = existing
      ? `id:${existing.id}`
      : row.code
        ? `code:${row.code}`
        : `name:${key(row.name)}`;
    const firstLine = claimed.get(target);
    if (firstLine !== undefined) {
      fail({
        code: 'DUPLICATE_ROW',
        detail: `Line ${firstLine} already sets this item.`,
      });
      plan.summary.errors += 1;
      continue;
    }
    claimed.set(target, row.line);

    // ── Category ──────────────────────────────────────────────────────────
    let category: CategoryRef | undefined;
    if (row.category) {
      const found = catByName.get(key(row.category));
      if (found) category = { id: found.id };
      else {
        let pending = pendingCategories.get(key(row.category));
        if (!pending) {
          pending = {
            code: uniqueCode(slugify(row.category, 'category'), usedCategoryCodes),
            name: row.category,
            displayOrder: nextOrder++,
          };
          pendingCategories.set(key(row.category), pending);
        }
        category = { newCode: pending.code };
      }
    } else if (!existing) {
      fail({
        code: 'CATEGORY_REQUIRED',
        field: 'category',
        detail: 'A new item needs a category.',
      });
      plan.summary.errors += 1;
      continue;
    }

    const priceAmount = row.priceAmount as number; // validated by the parser

    if (!existing) {
      const code = row.code ?? uniqueCode(slugify(row.name, 'item'), usedItemCodes);
      if (row.code) usedItemCodes.add(row.code);
      const fields: PlannedCreate['fields'] = { name: row.name, priceAmount };
      for (const f of OPTIONAL_FIELDS) {
        if (row[f] !== null) (fields as Record<string, unknown>)[f] = row[f];
      }
      if (row.station) fields.preparationStation = row.station;
      plan.creates.push({ code, category: category as CategoryRef, fields });
      if ('newCode' in (category as CategoryRef))
        usedNewCategoryCodes.add((category as { newCode: string }).newCode);
      out.code = code;
      out.action = 'CREATE';
      plan.summary.toCreate += 1;
      continue;
    }

    // ── Existing item: what would change ──────────────────────────────────
    out.code = existing.code;
    out.previousPriceAmount = existing.priceAmount;
    if (!row.category) out.category = catById.get(existing.categoryId)?.name ?? null;

    const fields: ItemFields = {};
    if (priceAmount !== existing.priceAmount) fields.priceAmount = priceAmount;
    if (row.code && row.name !== existing.name) fields.name = row.name; // rename only when matched by code
    for (const f of OPTIONAL_FIELDS) {
      const v = row[f];
      if (v !== null && v !== existing[f]) (fields as Record<string, unknown>)[f] = v;
    }
    if (row.station && row.station !== existing.preparationStation) {
      fields.preparationStation = row.station;
    }
    const categoryChanged =
      category !== undefined && !('id' in category && category.id === existing.categoryId);

    out.changes = [...Object.keys(fields).map((f) => (f === 'priceAmount' ? 'price' : f))];
    if (categoryChanged) out.changes.push('category');

    if (out.changes.length === 0) {
      out.action = 'UNCHANGED';
      plan.summary.unchanged += 1;
    } else if (strategy === 'SKIP') {
      out.action = 'SKIP';
      out.messages.push({ code: 'EXISTS_SKIPPED', detail: 'Item exists; left as it is.' });
      plan.summary.skipped += 1;
    } else {
      out.action = 'UPDATE';
      plan.updates.push({ id: existing.id, fields, ...(categoryChanged ? { category } : {}) });
      if (categoryChanged && category && 'newCode' in category)
        usedNewCategoryCodes.add(category.newCode);
      plan.summary.toUpdate += 1;
    }
  }

  plan.newCategories = [...pendingCategories.values()].filter((c) =>
    usedNewCategoryCodes.has(c.code),
  );
  return plan;
}
