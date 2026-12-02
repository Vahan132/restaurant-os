'use client';

import { useFloorPlan } from '@/lib/useFloorPlan';
import { useFeature } from '@/lib/useFeatures';
import { isRoom } from '@/lib/useRoomTimers';
import { RoomTimerBar } from './RoomTimerBar';

/** ROOMS-1: the room clock for an order's table — nothing for plain tables. */
export function RoomTimerForTable({ tableId, compact }: { tableId?: string | null; compact?: boolean }) {
  const roomsOn = useFeature('ROOMS');
  const { data: floors } = useFloorPlan();
  if (!roomsOn || !tableId || !floors) return null;
  const table = floors.flatMap((f) => f.tables).find((tbl) => tbl.id === tableId);
  if (!table || !isRoom(table)) return null;
  return <RoomTimerBar table={table} compact={compact} />;
}
