'use client';

import { useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import type { FloorResponse, TableResponse } from '@/api/generated/model';
import {
  FloorPlanCanvas,
  type Handle,
  type PlanSelection,
} from '@/components/tables/floor-plan-canvas';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/use-confirm';
import { getErrorMessage } from '@/lib/api-error';
import {
  FIXTURE_DEFAULTS,
  FIXTURE_KINDS,
  LIMITS,
  ROOM_PRESETS,
  TABLE_SHAPES,
  asLayout,
  clamp,
  defaultTableFor,
  findFreeSpots,
  newFixtureId,
  newLayout,
  presetPoints,
  resizeRoom,
  roomBox,
  snap,
  type FixtureKind,
  type FloorLayout,
  type LayoutFixture,
  type LayoutTable,
  type Point,
  type RoomPreset,
  type TableShape,
} from '@/lib/tables/floor-layout';
import { useSaveFloorLayout } from '@/lib/tables/use-floor-layout';
import { useTablesInvalidation } from '@/lib/tables/use-tables-data';
import { toast } from '@/stores/toast';

type Drag =
  | {
      kind: 'item';
      sel: { type: 'table' | 'fixture'; id: string };
      handle: Handle;
      start: Point;
      orig: { x: number; y: number; w: number; h: number; rotation: number };
      lockAspect: boolean;
    }
  | { kind: 'vertex'; index: number; start: Point; orig: Point };

const ROOM_COLORS = ['#faf6ee', '#ffffff', '#f5ede0', '#eef2e6', '#e8eef5', '#f3e8e8'];
const HISTORY_LIMIT = 80;

function toSvgPoint(svg: SVGSVGElement | null, clientX: number, clientY: number): Point {
  if (!svg) return { x: 0, y: 0 };
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (Number.isFinite(n)) onChange(clamp(n, min ?? -Infinity, max ?? Infinity));
    else setText(String(value));
  };
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-gray-600">{label}</span>
      <div className="flex items-center gap-1">
        <input
          type="number"
          inputMode="decimal"
          value={text}
          min={min}
          max={max}
          step={step}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
          className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm focus:border-brand focus:outline-none"
        />
        {suffix ? <span className="text-xs text-gray-500">{suffix}</span> : null}
      </div>
    </label>
  );
}

export function FloorPlanEditor({
  floor,
  tables,
  onClose,
}: {
  floor: FloorResponse;
  tables: TableResponse[];
  onClose: () => void;
}) {
  const t = useTranslations('tables.plan');
  const save = useSaveFloorLayout();
  const invalidate = useTablesInvalidation();
  const { ask, dialog } = useConfirm();

  const initial = useMemo(() => asLayout(floor.layout) ?? newLayout(), [floor.layout]);
  const [layout, setLayout] = useState<FloorLayout>(initial);
  const [past, setPast] = useState<FloorLayout[]>([]);
  const [future, setFuture] = useState<FloorLayout[]>([]);
  const [dirty, setDirty] = useState(!floor.layout);
  const [selected, setSelected] = useState<PlanSelection>(null);
  const [vertex, setVertex] = useState<number | null>(null);
  const [snapOn, setSnapOn] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(0.5);

  const svgRef = useRef<SVGSVGElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const dragBase = useRef<FloorLayout | null>(null);
  const moved = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const step = snapOn ? Math.max(5, Math.round(layout.grid / 2)) : 1;
  const floorTables = useMemo(() => tables.filter((x) => x.floorId === floor.id), [tables, floor.id]);
  const unplaced = floorTables.filter((x) => !layout.tables[x.id]);
  const box = roomBox(layout.room.points);
  const roomW = Math.round(box.maxX - box.minX);
  const roomH = Math.round(box.maxY - box.minY);

  /* ------------------------------ history ------------------------------ */
  const commit = useCallback((next: FloorLayout, recordFrom?: FloorLayout) => {
    const from = recordFrom ?? layoutRef.current;
    setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), from]);
    setFuture([]);
    setLayout(next);
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    setPast((p) => {
      const prev = p[p.length - 1];
      if (!prev) return p;
      setFuture((f) => [layoutRef.current, ...f]);
      setLayout(prev);
      setDirty(true);
      return p.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((f) => {
      const [next, ...rest] = f;
      if (!next) return f;
      setPast((p) => [...p, layoutRef.current]);
      setLayout(next);
      setDirty(true);
      return rest;
    });
  }, []);

  /* -------------------------------- zoom ------------------------------- */
  const fit = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const z = Math.min((vp.clientWidth - 24) / layoutRef.current.width, (vp.clientHeight - 24) / layoutRef.current.height);
    setZoom(clamp(z, 0.05, 3));
  }, []);
  useLayoutEffect(() => {
    fit();
  }, [fit]);

  /* ------------------------------ mutations ---------------------------- */
  const updateTable = (id: string, patch: Partial<LayoutTable>) => {
    const cur = layout.tables[id];
    if (!cur) return;
    commit({ ...layout, tables: { ...layout.tables, [id]: { ...cur, ...patch } } });
  };
  const updateFixture = (id: string, patch: Partial<LayoutFixture>) => {
    commit({ ...layout, fixtures: layout.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  };

  const roomCenter = (): Point => ({
    x: Math.round((box.minX + box.maxX) / 2),
    y: Math.round((box.minY + box.maxY) / 2),
  });

  const addFixture = (kind: FixtureKind) => {
    const d = FIXTURE_DEFAULTS[kind];
    const c = roomCenter();
    const f: LayoutFixture = {
      id: newFixtureId(),
      kind,
      x: c.x,
      y: c.y,
      w: d.w,
      h: d.h,
      rotation: 0,
      label: ['label', 'zone', 'kitchen', 'restroom', 'stage', 'bar'].includes(kind) ? t(`kinds.${kind}`) : null,
      color: null,
    };
    commit({ ...layout, fixtures: [...layout.fixtures, f] });
    setSelected({ type: 'fixture', id: f.id });
  };

  const placeTables = (list: TableResponse[]) => {
    if (!list.length) return;
    const spots = findFreeSpots(layout, list.length);
    const next = { ...layout.tables };
    list.forEach((tbl, i) => {
      const d = defaultTableFor(tbl.seatCapacity);
      const spot = spots[i] ?? { x: layout.width / 2, y: layout.height / 2 };
      next[tbl.id] = { x: spot.x, y: spot.y, rotation: 0, ...d };
    });
    commit({ ...layout, tables: next });
    const only = list.length === 1 ? list[0] : undefined;
    if (only) setSelected({ type: 'table', id: only.id });
  };

  const removeSelected = useCallback(() => {
    const L = layoutRef.current;
    if (selected?.type === 'fixture') {
      commit({ ...L, fixtures: L.fixtures.filter((f) => f.id !== selected.id) });
      setSelected(null);
    } else if (selected?.type === 'table') {
      const next = { ...L.tables };
      delete next[selected.id];
      commit({ ...L, tables: next });
      setSelected(null);
    } else if (selected?.type === 'room' && vertex !== null && L.room.points.length > 3) {
      commit({ ...L, room: { ...L.room, points: L.room.points.filter((_, i) => i !== vertex) } });
      setVertex(null);
    }
  }, [selected, vertex, commit]);

  const duplicateFixture = (f: LayoutFixture) => {
    const copy = { ...f, id: newFixtureId(), x: f.x + 40, y: f.y + 40 };
    commit({ ...layout, fixtures: [...layout.fixtures, copy] });
    setSelected({ type: 'fixture', id: copy.id });
  };

  const applyPreset = (preset: RoomPreset) => {
    commit({ ...layout, room: { ...layout.room, points: presetPoints(preset, roomW, roomH) } });
    setSelected({ type: 'room' });
  };

  const setRoomSize = (wM: number, hM: number) => {
    const w = clamp(Math.round(wM * 100), LIMITS.minRoom, LIMITS.maxRoom - 200);
    const h = clamp(Math.round(hM * 100), LIMITS.minRoom, LIMITS.maxRoom - 200);
    commit(resizeRoom(layout, w, h));
    requestAnimationFrame(fit);
  };

  /* ------------------------------ dragging ----------------------------- */
  const onItemPointerDown = (
    e: ReactPointerEvent,
    sel: { type: 'table' | 'fixture'; id: string },
    handle: Handle,
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelected(sel);
    setVertex(null);
    const item = sel.type === 'table' ? layout.tables[sel.id] : layout.fixtures.find((f) => f.id === sel.id);
    if (!item) return;
    const lockAspect =
      sel.type === 'table'
        ? (item as LayoutTable).shape === 'round' || (item as LayoutTable).shape === 'square'
        : ['pillar', 'plant'].includes((item as LayoutFixture).kind);
    drag.current = {
      kind: 'item',
      sel,
      handle,
      start: toSvgPoint(svgRef.current, e.clientX, e.clientY),
      orig: { x: item.x, y: item.y, w: item.w, h: item.h, rotation: item.rotation },
      lockAspect,
    };
    dragBase.current = layout;
  };

  const onVertexPointerDown = (e: ReactPointerEvent, index: number) => {
    e.stopPropagation();
    e.preventDefault();
    setVertex(index);
    const p = layout.room.points[index];
    if (!p) return;
    drag.current = { kind: 'vertex', index, start: toSvgPoint(svgRef.current, e.clientX, e.clientY), orig: { ...p } };
    dragBase.current = layout;
  };

  const onEdgeInsert = (e: ReactPointerEvent, after: number) => {
    e.stopPropagation();
    e.preventDefault();
    if (layout.room.points.length >= LIMITS.maxPoints) return;
    const pts = layout.room.points;
    const a = pts[after];
    const b = pts[(after + 1) % pts.length];
    if (!a || !b) return;
    const mid = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
    const next = [...pts.slice(0, after + 1), mid, ...pts.slice(after + 1)];
    const nl = { ...layout, room: { ...layout.room, points: next } };
    commit(nl);
    // Keep dragging the new corner right away.
    setVertex(after + 1);
    drag.current = { kind: 'vertex', index: after + 1, start: toSvgPoint(svgRef.current, e.clientX, e.clientY), orig: mid };
    dragBase.current = null; // already recorded by commit
    layoutRef.current = nl;
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const p = toSvgPoint(svgRef.current, e.clientX, e.clientY);
      const L = layoutRef.current;
      moved.current = true;
      if (d.kind === 'vertex') {
        const x = clamp(snap(d.orig.x + (p.x - d.start.x), step), 0, L.width);
        const y = clamp(snap(d.orig.y + (p.y - d.start.y), step), 0, L.height);
        const points = L.room.points.map((q, i) => (i === d.index ? { x, y } : q));
        setLayout({ ...L, room: { ...L.room, points } });
        return;
      }
      const o = d.orig;
      let patch: Partial<LayoutTable & LayoutFixture> = {};
      if (d.handle === 'move') {
        patch = {
          x: clamp(snap(o.x + (p.x - d.start.x), step), 0, L.width),
          y: clamp(snap(o.y + (p.y - d.start.y), step), 0, L.height),
        };
      } else if (d.handle === 'rotate') {
        const deg = (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI + 90;
        const stepDeg = e.shiftKey ? 1 : 15;
        patch = { rotation: ((Math.round(deg / stepDeg) * stepDeg) % 360 + 360) % 360 };
      } else {
        // Resize from the bottom-right corner in the item's own (rotated) frame.
        const rad = (o.rotation * Math.PI) / 180;
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        const lx = dx * Math.cos(rad) + dy * Math.sin(rad);
        const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
        let w = clamp(snap(Math.abs(lx) * 2, snapOn ? 5 : 1), LIMITS.minItem, 2000);
        let h = clamp(snap(Math.abs(ly) * 2, snapOn ? 5 : 1), LIMITS.minItem, 2000);
        if (d.lockAspect) w = h = Math.max(w, h);
        patch = { w, h };
      }
      if (d.sel.type === 'table') {
        const cur = L.tables[d.sel.id];
        if (cur) setLayout({ ...L, tables: { ...L.tables, [d.sel.id]: { ...cur, ...patch } } });
      } else {
        const id = d.sel.id;
        setLayout({ ...L, fixtures: L.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
      }
    };
    const onUp = () => {
      if (drag.current && moved.current && dragBase.current) {
        // Record the whole drag as one undo step.
        const base = dragBase.current;
        setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), base]);
        setFuture([]);
        setDirty(true);
      } else if (drag.current && moved.current) {
        setDirty(true);
      }
      drag.current = null;
      dragBase.current = null;
      moved.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [step, snapOn]);

  const updateTableRef = useRef(updateTable);
  updateTableRef.current = updateTable;
  const updateFixtureRef = useRef(updateFixture);
  updateFixtureRef.current = updateFixture;

  /* ------------------------------ keyboard ----------------------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === 'Escape') {
        setSelected(null);
        setVertex(null);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeSelected();
        return;
      }
      if (!selected || selected.type === 'room') return;
      const L = layoutRef.current;
      const item = selected.type === 'table' ? L.tables[selected.id] : L.fixtures.find((f) => f.id === selected.id);
      if (!item) return;
      const n = e.shiftKey ? 1 : Math.max(5, step);
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-n, 0],
        ArrowRight: [n, 0],
        ArrowUp: [0, -n],
        ArrowDown: [0, n],
      };
      let patch: Partial<LayoutTable> | null = null;
      const mv = moves[e.key];
      if (mv) {
        const [dx, dy] = mv;
        patch = { x: clamp(item.x + dx, 0, L.width), y: clamp(item.y + dy, 0, L.height) };
      } else if (e.key.toLowerCase() === 'r') {
        patch = { rotation: (item.rotation + (e.shiftKey ? 345 : 15)) % 360 };
      }
      if (!patch) return;
      e.preventDefault();
      if (selected.type === 'table') updateTableRef.current(selected.id, patch);
      else updateFixtureRef.current(selected.id, patch);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, step, undo, redo, removeSelected]);

  /* -------------------------------- save ------------------------------- */
  const doSave = async () => {
    try {
      await save.mutateAsync({ floorId: floor.id, layout });
      setDirty(false);
      await invalidate();
      toast.success(t('saved'));
    } catch (err) {
      toast.error(getErrorMessage(err, t('saveFailed')));
    }
  };

  const close = async () => {
    if (dirty && !(await ask({ title: t('unsavedTitle'), message: t('unsavedBody'), confirmLabel: t('discard'), cancelLabel: t('keepEditing'), danger: true }))) {
      return;
    }
    onClose();
  };

  const clearPlan = async () => {
    if (!(await ask({ title: t('clearTitle'), message: t('clearBody'), confirmLabel: t('clear'), cancelLabel: t('cancel'), danger: true }))) {
      return;
    }
    try {
      await save.mutateAsync({ floorId: floor.id, layout: null });
      await invalidate();
      toast.success(t('cleared'));
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, t('saveFailed')));
    }
  };

  /* ------------------------------ inspector ---------------------------- */
  const selTable = selected?.type === 'table' ? layout.tables[selected.id] : null;
  const selTableInfo = selected?.type === 'table' ? floorTables.find((x) => x.id === selected.id) : null;
  const selFixture = selected?.type === 'fixture' ? layout.fixtures.find((f) => f.id === selected.id) : null;

  const fixtureLabel = (f: LayoutFixture) => f.label ?? '';

  return (
    <div className="fixed inset-0 z-50 flex h-[100dvh] flex-col bg-white">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-gray-900">
            {t('editorTitle', { floor: floor.name })}
          </p>
          <p className="text-xs text-gray-500">
            {t('roomSize', { w: (roomW / 100).toFixed(1), h: (roomH / 100).toFixed(1) })}
            {dirty ? ` · ${t('unsaved')}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={undo} disabled={!past.length} title="Ctrl+Z">
            ↶ {t('undo')}
          </Button>
          <Button size="sm" variant="ghost" onClick={redo} disabled={!future.length} title="Ctrl+Shift+Z">
            ↷ {t('redo')}
          </Button>
          <span className="mx-1 h-5 w-px bg-gray-200" />
          <Button size="sm" variant="ghost" onClick={() => setZoom((z) => clamp(z / 1.25, 0.05, 3))}>
            −
          </Button>
          <span className="w-12 text-center text-xs text-gray-500">{Math.round(zoom * 100)}%</span>
          <Button size="sm" variant="ghost" onClick={() => setZoom((z) => clamp(z * 1.25, 0.05, 3))}>
            +
          </Button>
          <Button size="sm" variant="ghost" onClick={fit}>
            {t('fit')}
          </Button>
          <span className="mx-1 h-5 w-px bg-gray-200" />
          {floor.layout ? (
            <Button size="sm" variant="danger" onClick={clearPlan} disabled={save.isPending}>
              {t('clear')}
            </Button>
          ) : null}
          <Button size="sm" onClick={close}>
            {t('close')}
          </Button>
          <Button size="sm" variant="primary" onClick={doSave} disabled={save.isPending || !dirty}>
            {save.isPending ? t('saving') : t('save')}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Left: room + palette + unplaced tables */}
        <aside className="max-h-[28dvh] w-full shrink-0 space-y-5 overflow-y-auto border-b border-gray-200 p-3 md:max-h-none md:w-60 md:border-b-0 md:border-r">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('room')}</h3>
            <div className="grid grid-cols-3 gap-1">
              {ROOM_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="flex flex-col items-center gap-1 rounded-md border border-gray-200 p-1.5 text-[11px] text-gray-700 hover:border-brand hover:bg-gray-50"
                  title={t(`presets.${p}`)}
                >
                  <svg viewBox="0 0 100 70" className="h-7 w-10">
                    <polygon
                      points={presetPoints(p, 80, 50)
                        .map((q) => `${q.x - 90},${q.y - 90}`)
                        .join(' ')}
                      fill="#faf6ee"
                      stroke="#23201a"
                      strokeWidth={4}
                    />
                  </svg>
                  {t(`presets.${p}`)}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label={t('width')}
                value={roomW / 100}
                step={0.5}
                min={2}
                max={98}
                suffix="m"
                onChange={(v) => setRoomSize(v, roomH / 100)}
              />
              <NumberField
                label={t('depth')}
                value={roomH / 100}
                step={0.5}
                min={2}
                max={98}
                suffix="m"
                onChange={(v) => setRoomSize(roomW / 100, v)}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {ROOM_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => commit({ ...layout, room: { ...layout.room, color: c } })}
                  className={`h-6 w-6 rounded border ${
                    (layout.room.color ?? '#faf6ee') === c ? 'border-brand ring-2 ring-brand/40' : 'border-gray-300'
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelected({ type: 'room' });
                setVertex(null);
              }}
              className="w-full rounded-md border border-dashed border-gray-300 px-2 py-1.5 text-xs text-gray-600 hover:border-brand"
            >
              {t('editShape')}
            </button>
            <div className="space-y-1 text-xs text-gray-600">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />
                {t('snap')}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
                {t('grid')}
              </label>
              <label className="flex items-center gap-2">
                {t('gridSize')}
                <select
                  value={layout.grid}
                  onChange={(e) => commit({ ...layout, grid: Number(e.target.value) })}
                  className="rounded border border-gray-300 px-1 py-0.5"
                >
                  {[25, 50, 100].map((g) => (
                    <option key={g} value={g}>
                      {g} cm
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t('add')}</h3>
            <div className="grid grid-cols-2 gap-1">
              {FIXTURE_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addFixture(k)}
                  className="flex items-center gap-1.5 rounded-md border border-gray-200 px-2 py-1.5 text-left text-xs text-gray-700 hover:border-brand hover:bg-gray-50"
                >
                  <span
                    className="inline-block h-3 w-3 shrink-0 rounded-sm border border-gray-300"
                    style={{ background: FIXTURE_DEFAULTS[k].color }}
                  />
                  <span className="truncate">{t(`kinds.${k}`)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t('notPlaced', { count: unplaced.length })}
              </h3>
              {unplaced.length > 1 ? (
                <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={() => placeTables(unplaced)}>
                  {t('placeAll')}
                </button>
              ) : null}
            </div>
            {unplaced.length === 0 ? (
              <p className="text-xs text-gray-500">{floorTables.length ? t('allPlaced') : t('noTablesOnFloor')}</p>
            ) : (
              <ul className="space-y-1">
                {unplaced.map((tbl) => (
                  <li key={tbl.id}>
                    <button
                      type="button"
                      onClick={() => placeTables([tbl])}
                      className="flex w-full items-center justify-between rounded-md border border-gray-200 px-2 py-1.5 text-left text-xs hover:border-brand hover:bg-gray-50"
                    >
                      <span className="font-medium text-gray-900">{tbl.name}</span>
                      <span className="text-gray-500">
                        {tbl.seatCapacity} · {t('place')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>

        {/* Canvas */}
        <div
          ref={viewportRef}
          className="relative min-h-[40dvh] min-w-0 flex-1 overflow-auto bg-gray-100 p-3 md:min-h-0"
          onWheel={(e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.05, 3));
          }}
        >
          <div className="inline-block rounded-lg bg-white shadow-sm">
            <FloorPlanCanvas
              ref={svgRef}
              layout={layout}
              tables={floorTables}
              mode="edit"
              selected={selected}
              showGrid={showGrid}
              width={Math.round(layout.width * zoom)}
              fixtureLabel={fixtureLabel}
              onItemPointerDown={onItemPointerDown}
              onVertexPointerDown={onVertexPointerDown}
              onEdgeInsert={onEdgeInsert}
              onRoomPointerDown={(e) => {
                e.stopPropagation();
                setSelected({ type: 'room' });
                setVertex(null);
              }}
              onBackgroundPointerDown={() => {
                setSelected(null);
                setVertex(null);
              }}
            />
          </div>
          <p className="mt-2 text-xs text-gray-500">{t('hint')}</p>
        </div>

        {/* Inspector */}
        <aside className="max-h-[32dvh] w-full shrink-0 space-y-3 overflow-y-auto border-t border-gray-200 p-3 md:max-h-none md:w-64 md:border-l md:border-t-0">
          {selTable && selected?.type === 'table' ? (
            <>
              <div>
                <p className="text-sm font-semibold text-gray-900">{selTableInfo?.name}</p>
                <p className="text-xs text-gray-500">{t('seats', { count: selTableInfo?.seatCapacity ?? 0 })}</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-medium text-gray-600">{t('shape')}</span>
                <div className="grid grid-cols-3 gap-1">
                  {TABLE_SHAPES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        const patch: Partial<LayoutTable> = { shape: s as TableShape };
                        if (s === 'round' || s === 'square') patch.h = patch.w = Math.max(selTable.w, selTable.h);
                        if ((s === 'rect' || s === 'oval' || s === 'booth') && selTable.w === selTable.h) patch.w = Math.round(selTable.w * 1.6);
                        updateTable(selected.id, patch);
                      }}
                      className={`rounded-md border px-1.5 py-1 text-xs ${
                        selTable.shape === s ? 'border-brand bg-brand/10 text-brand' : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {t(`shapes.${s}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label={t('w')} value={selTable.w} min={LIMITS.minItem} max={2000} suffix="cm" onChange={(v) => updateTable(selected.id, selTable.shape === 'round' || selTable.shape === 'square' ? { w: v, h: v } : { w: v })} />
                <NumberField label={t('h')} value={selTable.h} min={LIMITS.minItem} max={2000} suffix="cm" onChange={(v) => updateTable(selected.id, selTable.shape === 'round' || selTable.shape === 'square' ? { w: v, h: v } : { h: v })} />
              </div>
              <RotationControls value={selTable.rotation} onChange={(r) => updateTable(selected.id, { rotation: r })} label={t('rotation')} />
              <Button size="sm" variant="danger" className="w-full" onClick={removeSelected}>
                {t('removeFromPlan')}
              </Button>
            </>
          ) : selFixture ? (
            <>
              <p className="text-sm font-semibold text-gray-900">{t(`kinds.${selFixture.kind}`)}</p>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-gray-600">{t('label')}</span>
                <input
                  value={selFixture.label ?? ''}
                  maxLength={60}
                  onChange={(e) => updateFixture(selFixture.id, { label: e.target.value || null })}
                  className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm focus:border-brand focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label={t('w')} value={selFixture.w} min={LIMITS.minItem} max={10000} suffix="cm" onChange={(v) => updateFixture(selFixture.id, { w: v })} />
                <NumberField label={t('h')} value={selFixture.h} min={LIMITS.minItem} max={10000} suffix="cm" onChange={(v) => updateFixture(selFixture.id, { h: v })} />
              </div>
              <RotationControls value={selFixture.rotation} onChange={(r) => updateFixture(selFixture.id, { rotation: r })} label={t('rotation')} />
              <label className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600">
                {t('color')}
                <input
                  type="color"
                  value={selFixture.color ?? FIXTURE_DEFAULTS[selFixture.kind].color}
                  onChange={(e) => updateFixture(selFixture.id, { color: e.target.value })}
                  className="h-7 w-12 cursor-pointer rounded border border-gray-300"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" onClick={() => duplicateFixture(selFixture)}>
                  {t('duplicate')}
                </Button>
                <Button size="sm" variant="danger" onClick={removeSelected}>
                  {t('delete')}
                </Button>
              </div>
            </>
          ) : selected?.type === 'room' ? (
            <>
              <p className="text-sm font-semibold text-gray-900">{t('roomShape')}</p>
              <p className="text-xs text-gray-600">{t('roomHelp')}</p>
              <p className="text-xs text-gray-500">{t('corners', { count: layout.room.points.length })}</p>
              {vertex !== null && layout.room.points[vertex] ? (
                <div className="space-y-2 rounded-md border border-gray-200 p-2">
                  <p className="text-xs font-medium text-gray-700">{t('corner', { n: vertex + 1 })}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField
                      label="X"
                      value={layout.room.points[vertex].x}
                      min={0}
                      max={layout.width}
                      suffix="cm"
                      onChange={(v) => commit({ ...layout, room: { ...layout.room, points: layout.room.points.map((q, i) => (i === vertex ? { ...q, x: v } : q)) } })}
                    />
                    <NumberField
                      label="Y"
                      value={layout.room.points[vertex].y}
                      min={0}
                      max={layout.height}
                      suffix="cm"
                      onChange={(v) => commit({ ...layout, room: { ...layout.room, points: layout.room.points.map((q, i) => (i === vertex ? { ...q, y: v } : q)) } })}
                    />
                  </div>
                  <Button size="sm" variant="danger" className="w-full" onClick={removeSelected} disabled={layout.room.points.length <= 3}>
                    {t('removeCorner')}
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <div className="space-y-2 text-xs text-gray-600">
              <p className="text-sm font-semibold text-gray-900">{t('howTo')}</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>{t('tips.room')}</li>
                <li>{t('tips.tables')}</li>
                <li>{t('tips.drag')}</li>
                <li>{t('tips.keys')}</li>
              </ul>
            </div>
          )}
        </aside>
      </div>
      {dialog}
    </div>
  );
}

function RotationControls({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const norm = (v: number) => ((Math.round(v) % 360) + 360) % 360;
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-gray-600">{label}</span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="secondary" onClick={() => onChange(norm(value - 15))} aria-label="-15°">
          ⟲
        </Button>
        <input
          type="range"
          min={0}
          max={359}
          value={value}
          onChange={(e) => onChange(norm(Number(e.target.value)))}
          className="min-w-0 flex-1"
        />
        <Button size="sm" variant="secondary" onClick={() => onChange(norm(value + 15))} aria-label="+15°">
          ⟳
        </Button>
        <span className="w-9 text-right text-xs text-gray-600">{value}°</span>
      </div>
    </div>
  );
}
