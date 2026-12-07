'use client';

import { useEffect, useRef, useState } from 'react';

export interface HourPoint {
  hour: number;
  today: number | null;
  lastWeek: number;
}

/**
 * HOME-2 — revenue by hour: today as a filled terracotta line up to the current
 * hour, the same weekday last week as a dashed grey line for the whole day.
 * Drawn at real pixel size so labels stay 12px at any width.
 */
export function HourlyChart({
  points,
  nowHour,
  format,
  nowLabel,
  ariaLabel,
}: {
  points: HourPoint[];
  nowHour: number | null;
  format: (minor: number) => string;
  nowLabel: string;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const max0 = Math.max(1, ...points.map((p) => Math.max(p.today ?? 0, p.lastWeek)));
  // Room for the longest axis label (~7px a character at 12px).
  const ml = Math.max(36, Math.ceil(format(max0).length * 7) + 10);
  const mr = 10;
  const mt = 22;
  const mb = 22;
  const max = max0;
  const n = Math.max(1, points.length - 1);
  const x = (i: number) => ml + ((W - ml - mr) * i) / n;
  const y = (v: number) => mt + (H - mt - mb) * (1 - v / max);
  const ticks = [0, max / 2, max];

  const lastWeekPath = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.lastWeek)}`).join('');
  const todayPts = points.flatMap((p, i) => (p.today === null ? [] : [{ i, v: p.today }]));
  const todayPath = todayPts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i)},${y(p.v)}`).join('');
  const firstPt = todayPts[0];
  const lastPt = todayPts[todayPts.length - 1];
  const area =
    firstPt && lastPt && todayPts.length > 1
      ? `${todayPath}L${x(lastPt.i)},${y(0)}L${x(firstPt.i)},${y(0)}Z`
      : '';
  const nowPt = nowHour === null ? undefined : todayPts.find((p) => points[p.i]?.hour === nowHour);
  const showEvery = W < 520 ? 2 : 1;

  return (
    <div ref={ref} className="relative min-h-[200px] flex-1">
      {W > 0 && (
        <svg
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={ariaLabel}
          style={{ fontSize: 12 }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={ml} x2={W - mr} y1={y(v)} y2={y(v)} stroke="#E5DED4" />
              <text x={ml - 6} y={y(v) + 4} textAnchor="end" fill="#978D80">
                {v ? format(v) : '0'}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % showEvery ? null : (
              <text key={p.hour} x={x(i)} y={H - 4} textAnchor="middle" fill="#978D80">
                {p.hour}
              </text>
            ),
          )}
          <path
            d={lastWeekPath}
            fill="none"
            stroke="#CFC6BA"
            strokeWidth={2}
            strokeDasharray="4 4"
          />
          {area && <path d={area} fill="rgba(190,77,43,0.14)" />}
          {todayPath && (
            <path
              d={todayPath}
              fill="none"
              stroke="#BE4D2B"
              strokeWidth={3}
              strokeLinejoin="round"
            />
          )}
          {nowPt && (
            <g>
              <circle
                cx={x(nowPt.i)}
                cy={y(nowPt.v)}
                r={5}
                fill="#BE4D2B"
                stroke="#fff"
                strokeWidth={2}
              />
              <text
                x={x(nowPt.i) + (nowPt.i > points.length / 2 ? -9 : 9)}
                y={y(nowPt.v) - 10}
                textAnchor={nowPt.i > points.length / 2 ? 'end' : 'start'}
                fill="#23201A"
                fontWeight={600}
                stroke="#fff"
                strokeWidth={4}
                paintOrder="stroke"
              >
                {nowLabel}
              </text>
            </g>
          )}
        </svg>
      )}
    </div>
  );
}
