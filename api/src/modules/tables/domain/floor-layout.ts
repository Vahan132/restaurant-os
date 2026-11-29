/**
 * FLOOR-PLAN-1 — the room plan of a floor (hall / room / terrace).
 *
 * Units are centimetres on a top-down canvas. Every placed item is stored by its
 * CENTRE (x, y), size (w × h) and clockwise rotation in degrees, so rotating
 * never moves it. The room outline is a polygon (rectangle, L, U, T or any
 * custom shape the owner draws).
 */

import { DomainError } from '../../../shared/domain/domain-error';

export const FLOOR_LAYOUT_VERSION = 1;

export const TABLE_SHAPES = ['rect', 'square', 'round', 'oval', 'booth'] as const;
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

export interface LayoutPoint {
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
  version: typeof FLOOR_LAYOUT_VERSION;
  /** Canvas size (cm). The room outline lies inside it. */
  width: number;
  height: number;
  /** Snap grid (cm). */
  grid: number;
  room: { points: LayoutPoint[]; color: string | null };
  fixtures: LayoutFixture[];
  /** Keyed by RestaurantTable.id — tables without an entry are "not placed yet". */
  tables: Record<string, LayoutTable>;
}

export const LAYOUT_LIMITS = {
  minCanvas: 200,
  maxCanvas: 10_000,
  minGrid: 5,
  maxGrid: 200,
  minPoints: 3,
  maxPoints: 64,
  maxFixtures: 300,
  maxTables: 500,
  minItem: 5,
  maxItem: 10_000,
  maxLabel: 60,
} as const;

export class InvalidFloorLayoutError extends DomainError {
  readonly code = 'INVALID_FLOOR_LAYOUT';
  constructor(message: string) {
    super(message);
  }
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function fail(msg: string): never {
  throw new InvalidFloorLayoutError(msg);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${field} must be a number.`);
  if (v < min || v > max) fail(`${field} must be between ${min} and ${max}.`);
  return Math.round(v * 10) / 10;
}

function rotation(v: unknown, field: string): number {
  if (v === undefined || v === null) return 0;
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${field} must be a number.`);
  const r = ((Math.round(v) % 360) + 360) % 360;
  return r;
}

function color(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !COLOR_RE.test(v)) fail(`${field} must be a #rrggbb colour.`);
  return v.toLowerCase();
}

/**
 * Validate + normalise an untrusted layout (from the admin editor). Rounds to
 * 1 mm, wraps rotations into [0, 360), drops nothing silently except table
 * entries whose id is not in `allowedTableIds` (when given).
 */
export function normalizeFloorLayout(
  input: unknown,
  allowedTableIds?: ReadonlySet<string>,
): FloorLayout {
  if (!isObject(input)) fail('Layout must be an object.');
  const L = LAYOUT_LIMITS;
  const width = num(input.width, 'width', L.minCanvas, L.maxCanvas);
  const height = num(input.height, 'height', L.minCanvas, L.maxCanvas);
  const grid = input.grid === undefined ? 50 : num(input.grid, 'grid', L.minGrid, L.maxGrid);

  // Room outline
  if (!isObject(input.room)) fail('room is required.');
  const rawPoints = input.room.points;
  if (!Array.isArray(rawPoints)) fail('room.points must be a list.');
  if (rawPoints.length < L.minPoints || rawPoints.length > L.maxPoints) {
    fail(`The room outline needs ${L.minPoints}–${L.maxPoints} corners.`);
  }
  const points = rawPoints.map((p, i) => {
    if (!isObject(p)) fail(`room.points[${i}] must be {x, y}.`);
    return {
      x: num(p.x, `room.points[${i}].x`, 0, width),
      y: num(p.y, `room.points[${i}].y`, 0, height),
    };
  });
  if (Math.abs(polygonArea(points)) < 1) fail('The room outline has no area.');

  // Fixtures
  const rawFixtures = input.fixtures ?? [];
  if (!Array.isArray(rawFixtures)) fail('fixtures must be a list.');
  if (rawFixtures.length > L.maxFixtures) fail(`At most ${L.maxFixtures} fixtures per floor.`);
  const seen = new Set<string>();
  const fixtures: LayoutFixture[] = rawFixtures.map((f, i) => {
    const at = `fixtures[${i}]`;
    if (!isObject(f)) fail(`${at} must be an object.`);
    if (typeof f.id !== 'string' || !ID_RE.test(f.id)) fail(`${at}.id is invalid.`);
    if (seen.has(f.id)) fail(`${at}.id is duplicated.`);
    seen.add(f.id);
    if (typeof f.kind !== 'string' || !(FIXTURE_KINDS as readonly string[]).includes(f.kind)) {
      fail(`${at}.kind is not supported.`);
    }
    let label: string | null = null;
    if (f.label !== undefined && f.label !== null && f.label !== '') {
      if (typeof f.label !== 'string') fail(`${at}.label must be text.`);
      label = f.label.trim().slice(0, L.maxLabel) || null;
    }
    return {
      id: f.id,
      kind: f.kind as FixtureKind,
      x: num(f.x, `${at}.x`, -L.maxItem, width + L.maxItem),
      y: num(f.y, `${at}.y`, -L.maxItem, height + L.maxItem),
      w: num(f.w, `${at}.w`, L.minItem, L.maxItem),
      h: num(f.h, `${at}.h`, L.minItem, L.maxItem),
      rotation: rotation(f.rotation, `${at}.rotation`),
      label,
      color: color(f.color, `${at}.color`),
    };
  });

  // Tables
  const rawTables = input.tables ?? {};
  if (!isObject(rawTables)) fail('tables must be an object keyed by table id.');
  const entries = Object.entries(rawTables);
  if (entries.length > L.maxTables) fail(`At most ${L.maxTables} tables per floor.`);
  const tables: Record<string, LayoutTable> = {};
  for (const [id, t] of entries) {
    if (!ID_RE.test(id)) fail(`Table id "${id.slice(0, 20)}" is invalid.`);
    if (allowedTableIds && !allowedTableIds.has(id)) continue; // moved / deleted table
    const at = `tables.${id}`;
    if (!isObject(t)) fail(`${at} must be an object.`);
    const shape = (t.shape ?? 'rect') as string;
    if (!(TABLE_SHAPES as readonly string[]).includes(shape)) fail(`${at}.shape is not supported.`);
    tables[id] = {
      x: num(t.x, `${at}.x`, 0, width),
      y: num(t.y, `${at}.y`, 0, height),
      w: num(t.w, `${at}.w`, L.minItem, 2000),
      h: num(t.h, `${at}.h`, L.minItem, 2000),
      rotation: rotation(t.rotation, `${at}.rotation`),
      shape: shape as TableShape,
    };
  }

  return {
    version: FLOOR_LAYOUT_VERSION,
    width,
    height,
    grid,
    room: { points, color: color(input.room.color, 'room.color') },
    fixtures,
    tables,
  };
}

/** Shoelace area (cm²); sign = winding direction. */
export function polygonArea(points: LayoutPoint[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Lenient read of a stored value: a valid layout or null (never throws). */
export function readStoredFloorLayout(value: unknown): FloorLayout | null {
  if (value === null || value === undefined) return null;
  try {
    return normalizeFloorLayout(value);
  } catch {
    return null;
  }
}
