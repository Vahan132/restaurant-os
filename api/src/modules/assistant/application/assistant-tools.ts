import { ACTION_TOOLS } from './action-tools';
import { MENU_TRANSLATION_TOOL } from './menu-translation-tool';
import { OwnApiClient } from './own-api.client';

/** JSON Schema for a tool's arguments (what MCP and the model see). */
export interface ToolSchema {
  [key: string]: unknown;
  type: 'object';
  properties: Record<string, object>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface ToolEnv {
  api: OwnApiClient;
  currency: string;
  timeZone: string;
  /** Today in the restaurant's time zone (YYYY-MM-DD). */
  today: string;
  /** Active branch: reports are limited to it, like the admin's Home. */
  branchId: string;
  /** AI-4: the account owner allowed sensitive actions (secrets, billing, HDM…). */
  sensitiveAllowed: boolean;
  /** AI-4: Gemini translation (menu translations always go through Gemini). */
  translate?: (
    source: string,
    targets: string[],
    items: { id: string; text: string }[],
  ) => Promise<{
    translations: Record<string, Record<string, string>>;
    errors: { id: string; locale: string; message: string }[];
  }>;
}

/** Shown to the user on the Confirm card before a change runs. */
export interface ChangePreview {
  title: string;
  details: string[];
  /** AI-4: shown with a warning on the Confirm card. */
  sensitive?: boolean;
  /**
   * AI-4: arguments to store for the Confirm instead of the model's (e.g. the
   * exact Gemini translations shown), so what runs is what the user saw.
   */
  args?: Record<string, unknown>;
}

export interface AssistantTool {
  name: string;
  description: string;
  inputSchema: ToolSchema;
  /** `write` tools never run without the user's Confirm. */
  kind: 'read' | 'write';
  run(args: Record<string, unknown>, env: ToolEnv): Promise<unknown>;
  /** write tools: what will change, in plain words, from live data. */
  preview?(args: Record<string, unknown>, env: ToolEnv): Promise<ChangePreview>;
}

/* ───────────────────────── helpers ───────────────────────── */

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD' };

export function money(minor: number, currency: string): string {
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    /* unknown currency code → 2 */
  }
  const major = minor / 10 ** digits;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(major);
  } catch {
    return `${major.toFixed(digits)} ${currency}`;
  }
}

function timeIn(iso: string | null | undefined, timeZone: string): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: 'short',
  }).format(new Date(iso));
}

const str = (v: unknown, max = 200): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;

function date(v: unknown, fallback: string): string {
  const s = str(v, 10);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function int(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
}

function list<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  return [];
}

/** Fraction digits of a currency (AMD/USD/EUR → 2, JPY → 0). */
function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** A price the user typed (350, 1 250.50, "350 AMD") → minor units, or null. */
export function toMinor(value: unknown, currency: string): number | null {
  const cleaned = typeof value === 'string' ? value.replace(/[^\d.,]/g, '').replace(',', '.') : '';
  const n = typeof value === 'number' ? value : /\d/.test(cleaned) ? Number(cleaned) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return null;
  return Math.round(n * 10 ** currencyDigits(currency));
}

const MAX_NEW_ITEMS = 40;
const STATIONS = ['KITCHEN', 'BAR', 'DESSERT', 'OTHER'];

interface NewItem {
  name: string;
  nameHy?: string;
  nameRu?: string;
  nameEn?: string;
  priceMinor: number | null;
}

/** Validates add_menu_items input the same way for the preview and the run. */
function parseNewItems(a: Record<string, unknown>, currency: string): NewItem[] {
  const raw = Array.isArray(a.items) ? a.items.slice(0, MAX_NEW_ITEMS) : [];
  const out: NewItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const name = str(o.name, 120);
    if (!name) continue;
    const opt = (v: unknown) => str(v, 120) || undefined;
    out.push({
      name,
      nameHy: opt(o.nameHy),
      nameRu: opt(o.nameRu),
      nameEn: opt(o.nameEn),
      priceMinor: toMinor(o.price, currency),
    });
  }
  if (out.length === 0) throw new Error('No valid items: each item needs a name.');
  return out;
}

/* ───────────────────────── response shapes (subset) ───────────────────────── */

interface Dashboard {
  todaysRevenueAmount: number;
  ordersToday: number;
  openOrders: number;
  occupiedTables: number;
  topItemsToday: { name: string; quantity: number }[];
}
interface Summary {
  totalRevenueAmount: number;
  closedOrderCount: number;
  averageOrderValueAmount: number;
  totalDiscountAmount: number;
  cancelledOrderCount: number;
  cancelledOrderValueAmount: number;
}
interface Bucket {
  bucket: string;
  revenueAmount: number;
  orderCount: number;
}
interface ItemRow {
  name: string;
  categoryName: string | null;
  quantity: number;
  revenueAmount: number;
  grossProfitAmount: number;
}
interface Order {
  id: string;
  orderNumber: number;
  type: string;
  tableId: string | null;
  status: string;
  paymentStatus: string;
  totals: { totalAmount: number };
  items: { nameSnapshot: string; quantity: number; status: string }[];
  createdAt?: string;
  closedAt?: string | null;
}
interface Table {
  id: string;
  name: string;
  status: string;
  seatCapacity: number;
}
interface LowStock {
  itemName: string | null;
  catalogName: { en?: string | null; hy?: string | null; ru?: string | null } | null;
  locationName: string;
  onHandBase: number;
  thresholdBase: number;
}
interface StockRow {
  itemId: string;
  name: string | null;
  catalogName: { en?: string | null; hy?: string | null; ru?: string | null } | null;
  baseUnit: string;
  onHandBase: number;
  lowStockThresholdBase: number | null;
  lowStock: boolean;
}
interface MenuItem {
  id: string;
  name: string;
  priceAmount: number;
  availability: string;
  status: string;
}
interface Category {
  id: string;
  name: string;
  status: string;
}
interface Reservation {
  id: string;
  reservedAt: string;
  customerName: string;
  guestCount: number;
  tableId: string | null;
  status: string;
  source?: string;
}
interface PinStatus {
  userId: string;
  fullName: string;
  roleName: string | null;
  locked: boolean;
}

const nameOf = (r: {
  itemName?: string | null;
  name?: string | null;
  catalogName?: LowStock['catalogName'];
}) => r.itemName ?? r.name ?? r.catalogName?.en ?? r.catalogName?.hy ?? r.catalogName?.ru ?? '—';

async function tableNames(env: ToolEnv): Promise<Map<string, string>> {
  try {
    const tables = list<Table>(await env.api.get('/tables'));
    return new Map(tables.map((t) => [t.id, t.name]));
  } catch {
    return new Map();
  }
}

/* ───────────────────────── tools ───────────────────────── */

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    name: 'get_today',
    kind: 'read',
    description:
      "Today's live figures for the active branch: revenue so far, orders, open orders, occupied tables and today's best-selling dishes.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const d = await env.api.get<Dashboard>('/reports/dashboard');
      return {
        date: env.today,
        revenue: money(d.todaysRevenueAmount, env.currency),
        orders: d.ordersToday,
        openOrders: d.openOrders,
        occupiedTables: d.occupiedTables,
        topDishes: d.topItemsToday
          .slice(0, 10)
          .map((i) => ({ name: i.name, quantity: i.quantity })),
      };
    },
  },
  {
    name: 'get_sales_summary',
    kind: 'read',
    description:
      'Sales totals for a date range (inclusive, restaurant time zone): revenue, closed checks, average check, discounts, cancellations. Compare periods by calling it twice.',
    inputSchema: {
      type: 'object',
      properties: { from: DATE, to: DATE },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    async run(a, env) {
      const from = date(a.from, env.today);
      const to = date(a.to, from);
      const s = await env.api.get<Summary>('/reports/sales/summary', {
        from,
        to,
        branchId: env.branchId,
      });
      return {
        from,
        to,
        revenue: money(s.totalRevenueAmount, env.currency),
        closedChecks: s.closedOrderCount,
        averageCheck: money(s.averageOrderValueAmount, env.currency),
        discounts: money(s.totalDiscountAmount, env.currency),
        cancelledChecks: s.cancelledOrderCount,
        cancelledValue: money(s.cancelledOrderValueAmount, env.currency),
      };
    },
  },
  {
    name: 'get_sales_over_time',
    kind: 'read',
    description:
      'Revenue and check count per hour (for one day) or per day/week/month (for a range). Use groupBy=hour with from=to for "by hour".',
    inputSchema: {
      type: 'object',
      properties: {
        from: DATE,
        to: DATE,
        groupBy: { type: 'string', enum: ['hour', 'day', 'week', 'month'] },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    async run(a, env) {
      const from = date(a.from, env.today);
      const groupBy = ['hour', 'day', 'week', 'month'].includes(String(a.groupBy))
        ? String(a.groupBy)
        : 'day';
      const to = groupBy === 'hour' ? from : date(a.to, from);
      const rows = list<Bucket>(
        await env.api.get('/reports/sales/timeseries', {
          from,
          to,
          groupBy,
          branchId: env.branchId,
        }),
      );
      return {
        from,
        to,
        groupBy,
        buckets: rows.slice(0, 120).map((b) => ({
          period: b.bucket,
          revenue: money(b.revenueAmount, env.currency),
          checks: b.orderCount,
        })),
      };
    },
  },
  {
    name: 'get_top_dishes',
    kind: 'read',
    description:
      'Best (or worst) selling dishes in a date range with quantity, revenue and gross profit.',
    inputSchema: {
      type: 'object',
      properties: {
        from: DATE,
        to: DATE,
        sortBy: { type: 'string', enum: ['revenue', 'quantity', 'profit'] },
        order: { type: 'string', enum: ['best', 'worst'] },
        limit: { type: 'integer', minimum: 1, maximum: 30 },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    async run(a, env) {
      const from = date(a.from, env.today);
      const to = date(a.to, from);
      const rows = list<ItemRow>(
        await env.api.get('/reports/sales/by-item', { from, to, branchId: env.branchId }),
      );
      const key =
        a.sortBy === 'quantity'
          ? 'quantity'
          : a.sortBy === 'profit'
            ? 'grossProfitAmount'
            : 'revenueAmount';
      rows.sort((x, y) => (y[key] as number) - (x[key] as number));
      if (a.order === 'worst') rows.reverse();
      return {
        from,
        to,
        dishes: rows.slice(0, int(a.limit, 10, 1, 30)).map((r) => ({
          name: r.name,
          category: r.categoryName,
          quantity: r.quantity,
          revenue: money(r.revenueAmount, env.currency),
          grossProfit: money(r.grossProfitAmount, env.currency),
        })),
      };
    },
  },
  {
    name: 'list_open_orders',
    kind: 'read',
    description:
      'Checks that are open right now: number, table, how long open, total, payment and kitchen status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const [orders, tables] = await Promise.all([
        env.api.get<Order[]>('/orders', { limit: 100 }),
        tableNames(env),
      ]);
      const now = Date.now();
      return list<Order>(orders).map((o) => ({
        check: o.orderNumber,
        table: o.tableId ? (tables.get(o.tableId) ?? '—') : o.type,
        openMinutes: o.createdAt
          ? Math.round((now - new Date(o.createdAt).getTime()) / 60000)
          : null,
        total: money(o.totals.totalAmount, env.currency),
        payment: o.paymentStatus,
        status: o.status,
        items: o.items.filter((i) => i.status !== 'CANCELLED').reduce((s, i) => s + i.quantity, 0),
      }));
    },
  },
  {
    name: 'get_check',
    kind: 'read',
    description:
      'One check by its number (recent checks, open or closed): items, totals, status, times.',
    inputSchema: {
      type: 'object',
      properties: { number: { type: 'integer', minimum: 1 } },
      required: ['number'],
      additionalProperties: false,
    },
    async run(a, env) {
      const n = int(a.number, 0, 1, 1e9);
      for (let page = 1; page <= 3; page++) {
        const orders = list<Order>(
          await env.api.get('/orders', { includeInactive: 'true', limit: 100, page }),
        );
        const o = orders.find((x) => x.orderNumber === n);
        if (o) {
          const tables = await tableNames(env);
          return {
            check: o.orderNumber,
            table: o.tableId ? (tables.get(o.tableId) ?? '—') : o.type,
            status: o.status,
            payment: o.paymentStatus,
            total: money(o.totals.totalAmount, env.currency),
            opened: timeIn(o.createdAt, env.timeZone),
            closed: timeIn(o.closedAt, env.timeZone),
            items: o.items.map((i) => ({
              name: i.nameSnapshot,
              quantity: i.quantity,
              status: i.status,
            })),
          };
        }
        if (orders.length < 100) break;
      }
      return { error: `Check #${n} was not found among the recent 300 checks.` };
    },
  },
  {
    name: 'list_low_stock',
    kind: 'read',
    description:
      'Stock items that are out or below their minimum right now, with location and quantities.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const rows = list<LowStock>(
        await env.api.get('/inventory/alerts/low-stock', { status: 'OPEN', limit: 100 }),
      );
      return rows.map((r) => ({
        item: nameOf(r),
        location: r.locationName,
        onHand: r.onHandBase,
        minimum: r.thresholdBase,
        out: r.onHandBase <= 0,
      }));
    },
  },
  {
    name: 'search_stock',
    kind: 'read',
    description:
      'Find stock items by name and show how much is on hand (quantities are in the base unit shown).',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', maxLength: 80 } },
      required: ['query'],
      additionalProperties: false,
    },
    async run(a, env) {
      const rows = list<StockRow>(
        await env.api.get('/inventory/stock', { search: str(a.query, 80), limit: 20 }),
      );
      return rows.map((r) => ({
        item: nameOf(r),
        onHand: r.onHandBase,
        unit: r.baseUnit,
        minimum: r.lowStockThresholdBase,
        low: r.lowStock,
      }));
    },
  },
  {
    name: 'find_dishes',
    kind: 'read',
    description:
      'Find menu dishes by name, or list the stop list (availability=UNAVAILABLE). Returns ids needed to change availability.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 80 },
        availability: { type: 'string', enum: ['AVAILABLE', 'UNAVAILABLE'] },
      },
      additionalProperties: false,
    },
    async run(a, env) {
      const rows = list<MenuItem>(
        await env.api.get('/menu/items', {
          q: str(a.query, 80),
          availability:
            a.availability === 'AVAILABLE' || a.availability === 'UNAVAILABLE'
              ? a.availability
              : undefined,
          limit: 30,
        }),
      );
      return rows.map((m) => ({
        id: m.id,
        name: m.name,
        price: money(m.priceAmount, env.currency),
        onStopList: m.availability !== 'AVAILABLE',
        active: m.status === 'ACTIVE',
      }));
    },
  },
  {
    name: 'list_menu_categories',
    kind: 'read',
    description:
      'Menu categories of this branch with their ids (needed to add dishes to an existing category).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const rows = list<Category>(await env.api.get('/menu/categories', { includeInactive: true }));
      return rows.map((c) => ({ id: c.id, name: c.name, active: c.status === 'ACTIVE' }));
    },
  },
  {
    name: 'list_reservations',
    kind: 'read',
    description:
      'Bookings for a day (default today), optionally one status. Returns ids needed to confirm a booking.',
    inputSchema: {
      type: 'object',
      properties: {
        date: DATE,
        status: {
          type: 'string',
          enum: ['PENDING', 'CONFIRMED', 'ARRIVED', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
        },
      },
      additionalProperties: false,
    },
    async run(a, env) {
      const day = date(a.date, env.today);
      const [rows, tables] = await Promise.all([
        env.api.get<Reservation[]>('/reservations', {
          date: day,
          status: str(a.status, 20),
          limit: 100,
        }),
        tableNames(env),
      ]);
      // Phone numbers stay out of the model's view on purpose.
      return list<Reservation>(rows)
        .sort((x, y) => x.reservedAt.localeCompare(y.reservedAt))
        .map((r) => ({
          id: r.id,
          time: timeIn(r.reservedAt, env.timeZone),
          name: r.customerName,
          guests: r.guestCount,
          table: r.tableId ? (tables.get(r.tableId) ?? '—') : null,
          status: r.status,
          source: r.source,
        }));
    },
  },
  {
    name: 'list_tables',
    kind: 'read',
    description:
      'Every table with its current status (available, occupied, reserved, cleaning) and seats.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const rows = list<Table>(await env.api.get('/tables'));
      const counts: Record<string, number> = {};
      for (const t of rows) counts[t.status] = (counts[t.status] ?? 0) + 1;
      return {
        counts,
        tables: rows.map((t) => ({ name: t.name, status: t.status, seats: t.seatCapacity })),
      };
    },
  },
  {
    name: 'list_staff_pins',
    kind: 'read',
    description:
      'Staff of this branch and whether their POS/KDS PIN is locked. Returns user ids needed to unlock.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_a, env) {
      const rows = list<PinStatus>(await env.api.get('/staff-pins/status'));
      return rows.map((p) => ({
        userId: p.userId,
        name: p.fullName,
        role: p.roleName,
        locked: p.locked,
      }));
    },
  },

  /* ───────────── changes: always behind the user's Confirm ───────────── */

  {
    name: 'set_dish_availability',
    kind: 'write',
    description:
      'Put a dish on the stop list (available=false) or back on sale (available=true) on every POS and the guest app. Needs the dish id from find_dishes. The user must confirm.',
    inputSchema: {
      type: 'object',
      properties: { itemId: { type: 'string', maxLength: 64 }, available: { type: 'boolean' } },
      required: ['itemId', 'available'],
      additionalProperties: false,
    },
    async preview(a, env) {
      const item = await env.api.get<MenuItem>(
        `/menu/items/${encodeURIComponent(String(a.itemId))}`,
      );
      return {
        title: a.available ? `Put "${item.name}" back on sale` : `Stop "${item.name}"`,
        details: [
          a.available
            ? 'Guests and staff can order it again on every POS and in the guest app.'
            : 'It disappears from ordering on every POS and in the guest app until you put it back.',
          `Price ${money(item.priceAmount, env.currency)}`,
        ],
      };
    },
    async run(a, env) {
      await env.api.patch(`/menu/items/${encodeURIComponent(String(a.itemId))}/availability`, {
        availability: a.available ? 'AVAILABLE' : 'UNAVAILABLE',
      });
      return { ok: true, itemId: a.itemId, onStopList: !a.available };
    },
  },
  {
    name: 'add_menu_items',
    kind: 'write',
    description:
      'Add new dishes or drinks to the menu, many at once, with prices. Use an existing category (categoryId from list_menu_categories) or create one (newCategoryName). ' +
      `Up to ${MAX_NEW_ITEMS} items. Keep each name exactly as the user wrote it, including size (e.g. "Cola 0,5"); ` +
      'fill nameHy/nameRu/nameEn only when the user gives or asks for translations. price is in the menu currency as the user wrote it (350 means 350). ' +
      'Check find_dishes first so you do not add a dish that already exists. The user must confirm.',
    inputSchema: {
      type: 'object',
      properties: {
        categoryId: { type: 'string', maxLength: 64 },
        newCategoryName: { type: 'string', maxLength: 80 },
        station: {
          type: 'string',
          enum: STATIONS,
          description: 'Where it is prepared. Drinks: BAR.',
        },
        items: {
          type: 'array',
          maxItems: MAX_NEW_ITEMS,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', maxLength: 120 },
              nameHy: { type: 'string', maxLength: 120 },
              nameRu: { type: 'string', maxLength: 120 },
              nameEn: { type: 'string', maxLength: 120 },
              price: { type: 'number', minimum: 0 },
            },
            required: ['name', 'price'],
            additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
    async preview(a, env) {
      const items = parseNewItems(a, env.currency);
      const station = STATIONS.includes(String(a.station)) ? String(a.station) : 'KITCHEN';
      let where: string;
      const newName = str(a.newCategoryName, 80);
      if (a.categoryId) {
        const cats = list<Category>(
          await env.api.get('/menu/categories', { includeInactive: true }),
        );
        const cat = cats.find((c) => c.id === a.categoryId);
        if (!cat) throw new Error('Unknown categoryId: call list_menu_categories first.');
        where = `in "${cat.name}"`;
      } else if (newName) {
        where = `in a new category "${newName}"`;
      } else {
        throw new Error('Give categoryId or newCategoryName.');
      }
      const lines = items.map(
        (i) =>
          `${i.name} — ${i.priceMinor === null ? 'no price' : money(i.priceMinor, env.currency)}`,
      );
      return {
        title: `Add ${items.length} item${items.length === 1 ? '' : 's'} ${where}`,
        details: [
          ...lines,
          `Station: ${station.toLowerCase()}. They go on sale right away on every POS and in the guest app.`,
        ],
      };
    },
    async run(a, env) {
      const items = parseNewItems(a, env.currency);
      const station = STATIONS.includes(String(a.station)) ? String(a.station) : 'KITCHEN';
      let categoryId = str(a.categoryId, 64);
      if (!categoryId) {
        const created = await env.api.post<Category>('/menu/categories', {
          name: str(a.newCategoryName, 80),
        });
        categoryId = created.id;
      }
      const added: string[] = [];
      const failed: { name: string; error: string }[] = [];
      const noPrice: string[] = [];
      for (const i of items) {
        let id: string;
        try {
          const created = await env.api.post<MenuItem>('/menu/items', {
            name: i.name,
            categoryId,
            preparationStation: station,
            ...(i.nameHy ? { nameHy: i.nameHy } : {}),
            ...(i.nameRu ? { nameRu: i.nameRu } : {}),
            ...(i.nameEn ? { nameEn: i.nameEn } : {}),
          });
          id = created.id;
        } catch (err) {
          failed.push({ name: i.name, error: (err as Error).message });
          continue;
        }
        added.push(i.name);
        if (i.priceMinor !== null && i.priceMinor > 0) {
          try {
            await env.api.patch(`/menu/items/${encodeURIComponent(id)}/price`, {
              priceAmount: i.priceMinor,
            });
          } catch (err) {
            noPrice.push(`${i.name} (${(err as Error).message})`);
          }
        }
      }
      return {
        ok: failed.length === 0 && noPrice.length === 0,
        categoryId,
        added: added.length,
        failed,
        addedWithoutPrice: noPrice,
      };
    },
  },
  {
    name: 'confirm_reservation',
    kind: 'write',
    description:
      'Confirm a PENDING booking (the guest is notified). Needs the id from list_reservations. The user must confirm.',
    inputSchema: {
      type: 'object',
      properties: { reservationId: { type: 'string', maxLength: 64 } },
      required: ['reservationId'],
      additionalProperties: false,
    },
    async preview(a, env) {
      const r = await env.api.get<Reservation>(
        `/reservations/${encodeURIComponent(String(a.reservationId))}`,
      );
      return {
        title: `Confirm the booking for ${r.customerName}`,
        details: [
          `${timeIn(r.reservedAt, env.timeZone)} · ${r.guestCount} guests`,
          'The guest is told the booking is confirmed.',
        ],
      };
    },
    async run(a, env) {
      await env.api.post(`/reservations/${encodeURIComponent(String(a.reservationId))}/confirm`);
      return { ok: true, reservationId: a.reservationId, status: 'CONFIRMED' };
    },
  },
  {
    name: 'unlock_staff_pin',
    kind: 'write',
    description:
      'Unlock a staff member locked out of POS/KDS after too many wrong PINs (their PIN stays the same). Needs the user id from list_staff_pins. The user must confirm.',
    inputSchema: {
      type: 'object',
      properties: { userId: { type: 'string', maxLength: 64 } },
      required: ['userId'],
      additionalProperties: false,
    },
    async preview(a, env) {
      const rows = list<PinStatus>(await env.api.get('/staff-pins/status'));
      const p = rows.find((x) => x.userId === a.userId);
      return {
        title: `Unlock the PIN of ${p?.fullName ?? 'this staff member'}`,
        details: ['They can sign in on POS and KDS again with the same PIN.'],
      };
    },
    async run(a, env) {
      await env.api.post(`/staff-pins/${encodeURIComponent(String(a.userId))}/unlock`);
      return { ok: true, userId: a.userId, locked: false };
    },
  },
  // AI-4: menu translations, always through Gemini.
  MENU_TRANSLATION_TOOL,
  // AI-3: everything else the admin can do, through the action catalog.
  ...ACTION_TOOLS,
];

export const toolByName = (name: string): AssistantTool | undefined =>
  ASSISTANT_TOOLS.find((t) => t.name === name);
