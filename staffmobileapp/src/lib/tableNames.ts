import { useMemo } from 'react';
import { useFloorPlan } from './useFloorPlan';

/** tableId → table name, from the cached floor plan. */
export function useTableNames(): Map<string, string> {
  const { data } = useFloorPlan();
  return useMemo(() => {
    const m = new Map<string, string>();
    for (const f of data ?? []) for (const tb of f.tables) m.set(tb.id, tb.name);
    return m;
  }, [data]);
}
