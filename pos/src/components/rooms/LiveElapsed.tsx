'use client';

import { elapsedLabel, useNow } from '@/lib/useRoomTimers';

/**
 * A running room clock that ticks every second ("1:07:42"). Its own component
 * so only the clock re-renders each second, not the screen around it.
 */
export function LiveElapsed({ startedAt }: { startedAt: string }) {
  const now = useNow(1_000);
  return <>{elapsedLabel(startedAt, now)}</>;
}
