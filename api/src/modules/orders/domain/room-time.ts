/**
 * ROOMS-1 — room time is charged per STARTED hour, at least one hour.
 * `graceMinutes` over a full hour are free: with 10 grace minutes, 1h10m bills
 * 1 hour and 1h11m bills 2 hours. Pure (no framework imports).
 */
export function chargedRoomHours(startedAt: Date, endedAt: Date, graceMinutes: number): number {
  const minutes = Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 60_000));
  const full = Math.floor(minutes / 60);
  const extra = minutes - full * 60;
  const hours = extra > Math.max(0, graceMinutes) ? full + 1 : full;
  return Math.max(1, hours);
}

export function roomTimeAmount(hours: number, hourlyRateAmount: number): number {
  return hours * hourlyRateAmount;
}

/** menuItemId used on room-time order lines (no menu item behind it). */
export function roomTimeMenuItemId(tableId: string): string {
  return `room-time:${tableId}`;
}
