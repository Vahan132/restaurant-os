import type { TableResponse } from '@/api/generated/model';

/**
 * ROOMS-1 — room fields on a table. The generated client predates them, so
 * they're read/written through these helpers until it is regenerated.
 */
export interface RoomFields {
  kind: 'TABLE' | 'ROOM';
  hourlyRateAmount: number | null;
  graceMinutes: number;
  timeAdgCode: string | null;
  timeDep: string | null;
}

export function roomOf(table: TableResponse | null | undefined): RoomFields {
  const r = (table ?? {}) as Partial<RoomFields>;
  return {
    kind: r.kind === 'ROOM' ? 'ROOM' : 'TABLE',
    hourlyRateAmount: typeof r.hourlyRateAmount === 'number' ? r.hourlyRateAmount : null,
    graceMinutes: typeof r.graceMinutes === 'number' ? r.graceMinutes : 0,
    timeAdgCode: r.timeAdgCode ?? null,
    timeDep: r.timeDep ?? null,
  };
}

export function isRoom(table: TableResponse | null | undefined): boolean {
  return roomOf(table).kind === 'ROOM';
}
