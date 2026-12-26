'use client';

import { forwardRef, type PointerEvent as ReactPointerEvent } from 'react';

import {
  FIXTURE_DEFAULTS,
  TABLE_STATUS_FILL,
  type FloorLayout,
  type LayoutFixture,
  type LayoutTable,
} from '@/lib/tables/floor-layout';

export type PlanSelection =
  | { type: 'table'; id: string }
  | { type: 'fixture'; id: string }
  | { type: 'room' }
  | null;

export type Handle = 'move' | 'resize' | 'rotate';

export interface PlanTableInfo {
  id: string;
  name: string;
  seatCapacity: number;
  status: string;
}

interface Props {
  layout: FloorLayout;
  tables: PlanTableInfo[];
  mode: 'edit' | 'view';
  selected?: PlanSelection;
  showGrid?: boolean;
  /** CSS width of the SVG (px); the drawing keeps its aspect ratio. */
  width?: number;
  fixtureLabel?: (f: LayoutFixture) => string;
  onItemPointerDown?: (e: ReactPointerEvent, sel: Exclude<PlanSelection, null | { type: 'room' }>, handle: Handle) => void;
  onVertexPointerDown?: (e: ReactPointerEvent, index: number) => void;
  onEdgeInsert?: (e: ReactPointerEvent, afterIndex: number) => void;
  onRoomPointerDown?: (e: ReactPointerEvent) => void;
  onBackgroundPointerDown?: (e: ReactPointerEvent) => void;
  onTableClick?: (tableId: string) => void;
}

const SELECT = '#be4d2b';

function fontFor(w: number, h: number, min = 14, max = 42): number {
  return Math.max(min, Math.min(max, Math.min(w, h) * 0.32));
}

/** Seats around a table, as small circles in the table's local frame. */
function chairs(t: LayoutTable, seats: number): { x: number; y: number }[] {
  const n = Math.max(0, Math.min(seats, 24));
  if (n === 0) return [];
  const gap = 16;
  if (t.shape === 'round' || t.shape === 'oval') {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(a) * (t.w / 2 + gap), y: Math.sin(a) * (t.h / 2 + gap) };
    });
  }
  if (t.shape === 'booth') {
    // Booth: seats along the long sides only.
    const top = Math.ceil(n / 2);
    const bottom = n - top;
    const row = (count: number, y: number) =>
      Array.from({ length: count }, (_, i) => ({ x: -t.w / 2 + ((i + 0.5) * t.w) / count, y }));
    return [...row(top, -t.h / 2 - gap), ...row(bottom, t.h / 2 + gap)];
  }
  // Rect / square: long sides first; an odd seat (or 8+) goes on the ends.
  const ends = n % 2 === 1 ? 1 : n >= 8 ? 2 : 0;
  const sideCount = n - ends;
  const top = Math.ceil(sideCount / 2);
  const bottom = sideCount - top;
  const out: { x: number; y: number }[] = [];
  const row = (count: number, y: number) => {
    for (let i = 0; i < count; i++) out.push({ x: -t.w / 2 + ((i + 0.5) * t.w) / count, y });
  };
  row(top, -t.h / 2 - gap);
  row(bottom, t.h / 2 + gap);
  if (ends >= 1) out.push({ x: -t.w / 2 - gap, y: 0 });
  if (ends === 2) out.push({ x: t.w / 2 + gap, y: 0 });
  return out;
}

function TableShapeEl({ t, fill, stroke, strokeWidth }: { t: LayoutTable; fill: string; stroke: string; strokeWidth: number }) {
  if (t.shape === 'round' || t.shape === 'oval') {
    return <ellipse cx={0} cy={0} rx={t.w / 2} ry={t.h / 2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (t.shape === 'booth') {
    return (
      <g>
        <rect x={-t.w / 2} y={-t.h / 2 - 22} width={t.w} height={t.h + 44} rx={14} fill="#e7d7c1" stroke="#a1887f" strokeWidth={3} />
        <rect x={-t.w / 2} y={-t.h / 2} width={t.w} height={t.h} rx={6} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      </g>
    );
  }
  return (
    <rect
      x={-t.w / 2}
      y={-t.h / 2}
      width={t.w}
      height={t.h}
      rx={t.shape === 'square' ? 8 : 10}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

function FixtureShape({ f, label }: { f: LayoutFixture; label: string }) {
  const color = f.color ?? FIXTURE_DEFAULTS[f.kind].color;
  const w = f.w;
  const h = f.h;
  const font = fontFor(w, h, 12, 36);
  const text = (fill: string) =>
    label ? (
      <text
        x={0}
        y={0}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={font}
        fill={fill}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        {label}
      </text>
    ) : null;

  switch (f.kind) {
    case 'wall':
      return <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={color} />;
    case 'window':
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#ffffff" stroke={color} strokeWidth={3} />
          <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke={color} strokeWidth={2} />
        </g>
      );
    case 'door': {
      // Opening in the wall + swing arc.
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="#ffffff" />
          <path
            d={`M ${-w / 2} ${h / 2} L ${-w / 2} ${h / 2 + w} A ${w} ${w} 0 0 0 ${w / 2} ${h / 2}`}
            fill="none"
            stroke={color}
            strokeWidth={3}
            strokeDasharray="10 6"
          />
          <line x1={-w / 2} y1={h / 2} x2={-w / 2} y2={h / 2 + w} stroke={color} strokeWidth={4} />
        </g>
      );
    }
    case 'entrance':
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={color} rx={4} />
          <path d={`M 0 ${h / 2 + 10} l -18 26 h 36 z`} fill={color} />
        </g>
      );
    case 'pillar':
      return <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={color} />;
    case 'plant':
      return (
        <g>
          <circle r={Math.min(w, h) / 2} fill={color} stroke="#16a34a" strokeWidth={3} />
          <circle r={Math.min(w, h) / 5} fill="#16a34a" />
        </g>
      );
    case 'stairs': {
      const steps = Math.max(3, Math.floor(h / 30));
      return (
        <g>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={color} stroke="#78716c" strokeWidth={3} />
          {Array.from({ length: steps - 1 }, (_, i) => (
            <line
              key={i}
              x1={-w / 2}
              x2={w / 2}
              y1={-h / 2 + ((i + 1) * h) / steps}
              y2={-h / 2 + ((i + 1) * h) / steps}
              stroke="#78716c"
              strokeWidth={2}
            />
          ))}
          {text('#44403c')}
        </g>
      );
    }
    case 'zone':
      return (
        <g>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={color}
            fillOpacity={0.55}
            stroke="#d97706"
            strokeWidth={3}
            strokeDasharray="14 8"
            rx={8}
          />
          {text('#92400e')}
        </g>
      );
    case 'label':
      return text(color);
    default: {
      const dark = ['bar', 'counter', 'cashier', 'sofa'].includes(f.kind);
      return (
        <g>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx={f.kind === 'sofa' ? 18 : 6}
            fill={color}
            stroke="#57534e"
            strokeWidth={2}
          />
          {text(dark ? '#ffffff' : '#44403c')}
        </g>
      );
    }
  }
}

function Handles({
  w,
  h,
  onPointerDown,
}: {
  w: number;
  h: number;
  onPointerDown: (e: ReactPointerEvent, handle: Handle) => void;
}) {
  const pad = 10;
  return (
    <g>
      <rect
        x={-w / 2 - pad}
        y={-h / 2 - pad}
        width={w + 2 * pad}
        height={h + 2 * pad}
        fill="none"
        stroke={SELECT}
        strokeWidth={3}
        strokeDasharray="10 6"
        style={{ pointerEvents: 'none' }}
      />
      <line x1={0} y1={-h / 2 - pad} x2={0} y2={-h / 2 - 50} stroke={SELECT} strokeWidth={3} />
      <circle
        cx={0}
        cy={-h / 2 - 50}
        r={14}
        fill="#fff"
        stroke={SELECT}
        strokeWidth={4}
        style={{ cursor: 'grab' }}
        onPointerDown={(e) => onPointerDown(e, 'rotate')}
      />
      <rect
        x={w / 2 + pad - 13}
        y={h / 2 + pad - 13}
        width={26}
        height={26}
        fill={SELECT}
        style={{ cursor: 'nwse-resize' }}
        onPointerDown={(e) => onPointerDown(e, 'resize')}
      />
    </g>
  );
}

/**
 * SVG drawing of a floor plan (room outline, fixtures, tables with chairs).
 * Used read-only in the live view and interactively in the editor.
 */
export const FloorPlanCanvas = forwardRef<SVGSVGElement, Props>(function FloorPlanCanvas(
  {
    layout,
    tables,
    mode,
    selected = null,
    showGrid = mode === 'edit',
    width,
    fixtureLabel = (f) => f.label ?? '',
    onItemPointerDown,
    onVertexPointerDown,
    onEdgeInsert,
    onRoomPointerDown,
    onBackgroundPointerDown,
    onTableClick,
  },
  ref,
) {
  const byId = new Map(tables.map((t) => [t.id, t]));
  const pts = layout.room.points;
  const path = pts.map((p) => `${p.x},${p.y}`).join(' ');
  const edit = mode === 'edit';
  const roomSelected = selected?.type === 'room';

  // Zones and floor-level fixtures first, then tables, then walls/doors on top.
  const under = layout.fixtures.filter((f) => ['zone', 'kitchen', 'restroom', 'stage'].includes(f.kind));
  const over = layout.fixtures.filter((f) => !under.includes(f));

  const renderFixture = (f: LayoutFixture) => {
    const isSel = selected?.type === 'fixture' && selected.id === f.id;
    return (
      <g
        key={f.id}
        transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`}
        style={{ cursor: edit ? 'move' : 'default' }}
        onPointerDown={edit ? (e) => onItemPointerDown?.(e, { type: 'fixture', id: f.id }, 'move') : undefined}
      >
        <FixtureShape f={f} label={fixtureLabel(f)} />
        {edit && f.kind === 'label' ? (
          <rect x={-f.w / 2} y={-f.h / 2} width={f.w} height={f.h} fill="transparent" />
        ) : null}
        {edit && isSel ? (
          <Handles
            w={f.w}
            h={f.h}
            onPointerDown={(e, handle) => onItemPointerDown?.(e, { type: 'fixture', id: f.id }, handle)}
          />
        ) : null}
      </g>
    );
  };

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={width}
      className="block h-auto max-w-none touch-none select-none"
      style={width ? undefined : { width: '100%' }}
      onPointerDown={edit ? onBackgroundPointerDown : undefined}
    >
      <defs>
        <pattern id="fp-grid" width={layout.grid} height={layout.grid} patternUnits="userSpaceOnUse">
          <path d={`M ${layout.grid} 0 L 0 0 0 ${layout.grid}`} fill="none" stroke="#e7e5e4" strokeWidth={1.5} />
        </pattern>
        <pattern id="fp-grid-m" width={100} height={100} patternUnits="userSpaceOnUse">
          <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#d6d3d1" strokeWidth={2} />
        </pattern>
      </defs>

      <rect x={0} y={0} width={layout.width} height={layout.height} fill="#f5f5f4" />
      {showGrid ? (
        <>
          <rect x={0} y={0} width={layout.width} height={layout.height} fill="url(#fp-grid)" />
          <rect x={0} y={0} width={layout.width} height={layout.height} fill="url(#fp-grid-m)" />
        </>
      ) : null}

      {/* Room */}
      <polygon
        points={path}
        fill={layout.room.color ?? '#faf6ee'}
        stroke={roomSelected ? SELECT : '#23201a'}
        strokeWidth={roomSelected ? 14 : 12}
        strokeLinejoin="miter"
        style={{ cursor: edit ? 'pointer' : 'default' }}
        onPointerDown={edit ? onRoomPointerDown : undefined}
      />

      {under.map(renderFixture)}

      {/* Tables */}
      {Object.entries(layout.tables).map(([id, t]) => {
        const info = byId.get(id);
        if (!info) return null;
        const isSel = selected?.type === 'table' && selected.id === id;
        const colors = edit
          ? { fill: '#ffffff', stroke: '#57534e' }
          : (TABLE_STATUS_FILL[info.status] ?? { fill: '#dcfce7', stroke: '#16a34a' });
        const font = fontFor(t.w, t.h, 16, 40);
        return (
          <g
            key={id}
            transform={`translate(${t.x} ${t.y}) rotate(${t.rotation})`}
            style={{ cursor: edit ? 'move' : 'pointer' }}
            onPointerDown={edit ? (e) => onItemPointerDown?.(e, { type: 'table', id }, 'move') : undefined}
            onClick={!edit ? () => onTableClick?.(id) : undefined}
          >
            {chairs(t, info.seatCapacity).map((c, i) => (
              <circle key={i} cx={c.x} cy={c.y} r={11} fill="#ffffff" stroke="#a8a29e" strokeWidth={3} />
            ))}
            <TableShapeEl t={t} fill={colors.fill} stroke={isSel && !edit ? SELECT : colors.stroke} strokeWidth={isSel && !edit ? 7 : 4} />
            <g transform={`rotate(${-t.rotation})`}>
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={font}
                fontWeight={700}
                fill="#23201a"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {info.name}
              </text>
            </g>
            {edit && isSel ? (
              <Handles
                w={t.w}
                h={t.h}
                onPointerDown={(e, handle) => onItemPointerDown?.(e, { type: 'table', id }, handle)}
              />
            ) : null}
          </g>
        );
      })}

      {over.map(renderFixture)}

      {/* Room corner + edge handles */}
      {edit && roomSelected ? (
        <g>
          {pts.map((p, i) => {
            const q = pts[(i + 1) % pts.length] ?? p;
            return (
              <circle
                key={`e${i}`}
                cx={(p.x + q.x) / 2}
                cy={(p.y + q.y) / 2}
                r={12}
                fill="#ffffff"
                stroke={SELECT}
                strokeWidth={3}
                strokeDasharray="4 3"
                style={{ cursor: 'copy' }}
                onPointerDown={(e) => onEdgeInsert?.(e, i)}
              />
            );
          })}
          {pts.map((p, i) => (
            <circle
              key={`v${i}`}
              cx={p.x}
              cy={p.y}
              r={18}
              fill={SELECT}
              stroke="#ffffff"
              strokeWidth={4}
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => onVertexPointerDown?.(e, i)}
            />
          ))}
        </g>
      ) : null}
    </svg>
  );
});
