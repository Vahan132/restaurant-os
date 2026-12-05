/**
 * FLOOR-PLAN-1 — client model of a floor's room plan (mirrors the API's
 * normalizeFloorLayout). Units: centimetres. Items are stored by CENTRE (x, y),
 * size (w × h) and clockwise rotation in degrees.
 */

export const TABLE_SHAPES = ['round', 'square', 'rect', 'oval', 'booth'] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];

export const FIXTURE_KINDS = [
  'wall',
  'door',
  'window',
  'entrance',
  'bar',
  'counter',
  'cashier',
  'kitchen',
  'restroom',
  'stairs',
  'stage',
  'pillar',
  'plant',
  'sofa',
  'zone',
  'label',
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

export interface Point {
  x: number;
  y: number;
}

export interface LayoutFixture {
  id: string;
  kind: FixtureKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  label: string | null;
  color: string | null;
}

export interface LayoutTable {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  shape: TableShape;
}

export interface FloorLayout {
  version: 1;
  width: number;
  height: number;
  grid: number;
  room: { points: Point[]; color: string | null };
  fixtures: LayoutFixture[];
  tables: Record<string, LayoutTable>;
}

export const ROOM_PRESETS = ['rect', 'L', 'U', 'T', 'octagon'] as const;
export type RoomPreset = (typeof ROOM_PRESETS)[number];

export const LIMITS = {
  minRoom: 200,
  maxRoom: 10_000,
  minItem: 10,
  maxPoints: 64,
} as const;

/** Canvas margin around the room so walls/doors on the edge stay visible. */
export const MARGIN = 100;

/** Room outline for a preset, inside a W × H box starting at (MARGIN, MARGIN). */
export function presetPoints(preset: RoomPreset, w: number, h: number): Point[] {
  const p = (fx: number, fy: number): Point => ({
    x: Math.round(MARGIN + fx * w),
    y: Math.round(MARGIN + fy * h),
  });
  switch (preset) {
    case 'L':
      return [p(0, 0), p(1, 0), p(1, 0.5), p(0.5, 0.5), p(0.5, 1), p(0, 1)];
    case 'U':
      return [p(0, 0), p(0.3, 0), p(0.3, 0.55), p(0.7, 0.55), p(0.7, 0), p(1, 0), p(1, 1), p(0, 1)];
    case 'T':
      return [p(0, 0), p(1, 0), p(1, 0.4), p(0.68, 0.4), p(0.68, 1), p(0.32, 1), p(0.32, 0.4), p(0, 0.4)];
    case 'octagon': {
      const cx = Math.min(0.25, (0.25 * h) / w);
      const cy = Math.min(0.25, (0.25 * w) / h);
      return [p(cx, 0), p(1 - cx, 0), p(1, cy), p(1, 1 - cy), p(1 - cx, 1), p(cx, 1), p(0, 1 - cy), p(0, cy)];
    }
    case 'rect':
    default:
      return [p(0, 0), p(1, 0), p(1, 1), p(0, 1)];
  }
}

export function newLayout(roomW = 1200, roomH = 800, preset: RoomPreset = 'rect'): FloorLayout {
  return {
    version: 1,
    width: roomW + 2 * MARGIN,
    height: roomH + 2 * MARGIN,
    grid: 50,
    room: { points: presetPoints(preset, roomW, roomH), color: null },
    fixtures: [],
    tables: {},
  };
}

/** Bounding box of the room outline. */
export function roomBox(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * Resize the room to W × H (cm): scales the outline and moves everything with it,
 * and resizes the canvas to the new room plus margin.
 */
export function resizeRoom(layout: FloorLayout, roomW: number, roomH: number): FloorLayout {
  const b = roomBox(layout.room.points);
  const sx = roomW / Math.max(1, b.maxX - b.minX);
  const sy = roomH / Math.max(1, b.maxY - b.minY);
  const mx = (x: number) => Math.round(MARGIN + (x - b.minX) * sx);
  const my = (y: number) => Math.round(MARGIN + (y - b.minY) * sy);
  const tables: Record<string, LayoutTable> = {};
  for (const [id, t] of Object.entries(layout.tables)) tables[id] = { ...t, x: mx(t.x), y: my(t.y) };
  return {
    ...layout,
    width: roomW + 2 * MARGIN,
    height: roomH + 2 * MARGIN,
    room: { ...layout.room, points: layout.room.points.map((p) => ({ x: mx(p.x), y: my(p.y) })) },
    fixtures: layout.fixtures.map((f) => ({ ...f, x: mx(f.x), y: my(f.y) })),
    tables,
  };
}

export function snap(v: number, step: number): number {
  return step > 1 ? Math.round(v / step) * step : Math.round(v);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Default table footprint from the seat count. */
export function defaultTableFor(seats: number): Pick<LayoutTable, 'w' | 'h' | 'shape'> {
  if (seats <= 2) return { w: 70, h: 70, shape: 'round' };
  if (seats <= 4) return { w: 90, h: 90, shape: 'square' };
  if (seats <= 6) return { w: 160, h: 90, shape: 'rect' };
  if (seats <= 8) return { w: 200, h: 100, shape: 'rect' };
  return { w: Math.min(600, 200 + (seats - 8) * 30), h: 110, shape: 'rect' };
}

export const FIXTURE_DEFAULTS: Record<FixtureKind, { w: number; h: number; color: string }> = {
  wall: { w: 300, h: 15, color: '#4b4537' },
  door: { w: 90, h: 15, color: '#b7791f' },
  window: { w: 150, h: 12, color: '#7dd3fc' },
  entrance: { w: 140, h: 20, color: '#be4d2b' },
  bar: { w: 300, h: 70, color: '#8b5e3c' },
  counter: { w: 200, h: 60, color: '#a1887f' },
  cashier: { w: 120, h: 60, color: '#7d8b6a' },
  kitchen: { w: 400, h: 300, color: '#e7e5e4' },
  restroom: { w: 250, h: 200, color: '#e0f2fe' },
  stairs: { w: 120, h: 250, color: '#d6d3d1' },
  stage: { w: 400, h: 250, color: '#ede9fe' },
  pillar: { w: 40, h: 40, color: '#78716c' },
  plant: { w: 50, h: 50, color: '#86efac' },
  sofa: { w: 200, h: 80, color: '#d4a373' },
  zone: { w: 300, h: 300, color: '#fef3c7' },
  label: { w: 200, h: 50, color: '#23201a' },
};

let seq = 0;
export function newFixtureId(): string {
  seq = (seq + 1) % 1_000_000;
  return `f${Date.now().toString(36)}${seq.toString(36)}`;
}

/** Ray-casting point-in-polygon. */
export function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) continue;
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Free spots for `count` new tables: a grid walk over the room box, keeping only
 * spots inside the outline and away from already-placed tables.
 */
export function findFreeSpots(layout: FloorLayout, count: number, step = 160): Point[] {
  const b = roomBox(layout.room.points);
  const taken = Object.values(layout.tables).map((t) => ({ x: t.x, y: t.y }));
  const out: Point[] = [];
  for (let y = b.minY + step / 2; y < b.maxY && out.length < count; y += step) {
    for (let x = b.minX + step / 2; x < b.maxX && out.length < count; x += step) {
      const p = { x: Math.round(x), y: Math.round(y) };
      if (!pointInPolygon(p, layout.room.points)) continue;
      if ([...taken, ...out].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < step * 0.8)) continue;
      out.push(p);
    }
  }
  // Room full: stack the rest in the middle.
  while (out.length < count) {
    out.push({ x: Math.round((b.minX + b.maxX) / 2), y: Math.round((b.minY + b.maxY) / 2) });
  }
  return out;
}

/** Read a server value as a layout, or null. */
export function asLayout(value: unknown): FloorLayout | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<FloorLayout>;
  if (!v.room || !Array.isArray(v.room.points) || typeof v.width !== 'number') return null;
  return {
    version: 1,
    width: v.width,
    height: v.height ?? v.width,
    grid: v.grid ?? 50,
    room: { points: v.room.points, color: v.room.color ?? null },
    fixtures: Array.isArray(v.fixtures) ? v.fixtures : [],
    tables: v.tables && typeof v.tables === 'object' ? v.tables : {},
  };
}

export const TABLE_STATUS_FILL: Record<string, { fill: string; stroke: string }> = {
  AVAILABLE: { fill: '#dcfce7', stroke: '#16a34a' },
  OCCUPIED: { fill: '#fee2e2', stroke: '#dc2626' },
  RESERVED: { fill: '#fef3c7', stroke: '#d97706' },
  CLEANING: { fill: '#dbeafe', stroke: '#2563eb' },
  DISABLED: { fill: '#f3f4f6', stroke: '#9ca3af' },
};
