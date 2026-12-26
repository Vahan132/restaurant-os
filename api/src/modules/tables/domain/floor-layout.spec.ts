import {
  InvalidFloorLayoutError,
  normalizeFloorLayout,
  polygonArea,
  readStoredFloorLayout,
} from './floor-layout';

const base = () => ({
  width: 1200,
  height: 800,
  grid: 50,
  room: {
    // L-shaped hall
    points: [
      { x: 0, y: 0 },
      { x: 1200, y: 0 },
      { x: 1200, y: 400 },
      { x: 600, y: 400 },
      { x: 600, y: 800 },
      { x: 0, y: 800 },
    ],
    color: '#FAF6EE',
  },
  fixtures: [
    { id: 'bar1', kind: 'bar', x: 900, y: 100, w: 400, h: 80, rotation: 0, label: 'Bar' },
    { id: 'door1', kind: 'door', x: 300, y: 800, w: 90, h: 10, rotation: -90 },
  ],
  tables: {
    t1: { x: 150, y: 150, w: 80, h: 80, rotation: 45.4, shape: 'round' },
    t2: { x: 300, y: 600, w: 160, h: 80, rotation: 370, shape: 'rect' },
  },
});

describe('FLOOR-PLAN-1 normalizeFloorLayout', () => {
  it('accepts an L-shaped room with fixtures and tables, normalising values', () => {
    const l = normalizeFloorLayout(base());
    expect(l.version).toBe(1);
    expect(l.room.points).toHaveLength(6);
    expect(l.room.color).toBe('#faf6ee');
    expect(l.fixtures[1].rotation).toBe(270); // -90 wraps
    expect(l.fixtures[1].label).toBeNull();
    expect(l.tables.t1.rotation).toBe(45);
    expect(l.tables.t2.rotation).toBe(10); // 370 wraps
    expect(l.tables.t2.shape).toBe('rect');
  });

  it('drops tables that are not on the floor any more', () => {
    const l = normalizeFloorLayout(base(), new Set(['t1']));
    expect(Object.keys(l.tables)).toEqual(['t1']);
  });

  it('defaults the grid, fixtures and tables when omitted', () => {
    const { width, height, room } = base();
    const l = normalizeFloorLayout({ width, height, room });
    expect(l.grid).toBe(50);
    expect(l.fixtures).toEqual([]);
    expect(l.tables).toEqual({});
  });

  it.each([
    ['not an object', null],
    ['tiny canvas', { ...base(), width: 10 }],
    [
      'two corners',
      {
        ...base(),
        room: {
          points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ],
        },
      },
    ],
    [
      'flat room',
      {
        ...base(),
        room: {
          points: [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 200, y: 0 },
          ],
        },
      },
    ],
    [
      'corner outside canvas',
      {
        ...base(),
        room: {
          points: [
            { x: 0, y: 0 },
            { x: 5000, y: 0 },
            { x: 0, y: 10 },
          ],
        },
      },
    ],
    [
      'unknown fixture',
      { ...base(), fixtures: [{ id: 'a', kind: 'rocket', x: 1, y: 1, w: 10, h: 10 }] },
    ],
    [
      'duplicate fixture id',
      {
        ...base(),
        fixtures: [
          { id: 'a', kind: 'wall', x: 1, y: 1, w: 10, h: 10 },
          { id: 'a', kind: 'wall', x: 2, y: 2, w: 10, h: 10 },
        ],
      },
    ],
    ['bad colour', { ...base(), room: { ...base().room, color: 'red' } }],
    ['bad table shape', { ...base(), tables: { t1: { x: 1, y: 1, w: 50, h: 50, shape: 'star' } } }],
    ['NaN position', { ...base(), tables: { t1: { x: NaN, y: 1, w: 50, h: 50 } } }],
  ])('rejects %s', (_name, input) => {
    expect(() => normalizeFloorLayout(input)).toThrow(InvalidFloorLayoutError);
  });

  it('computes polygon area', () => {
    expect(Math.abs(polygonArea(base().room.points))).toBe(1200 * 400 + 600 * 400);
  });

  it('reads stored values leniently', () => {
    expect(readStoredFloorLayout(null)).toBeNull();
    expect(readStoredFloorLayout({ broken: true })).toBeNull();
    expect(readStoredFloorLayout(base())?.width).toBe(1200);
  });
});
