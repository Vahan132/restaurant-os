import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getAuthControllerMeQueryKey } from '@/api/generated/auth/auth';
import { useFloorDataInvalidator } from '@/lib/useActiveOrders';
import { useRealtime } from './RealtimeProvider';
import { useRealtimeEvent } from './useRealtimeEvent';

/** Keeps tables/orders fresh and permissions live (POS web parity). */
export function useFloorRealtimeSync(): void {
  const invalidate = useFloorDataInvalidator();
  const { reconnectCount } = useRealtime();
  useRealtimeEvent('table.status_changed', () => invalidate());
  useRealtimeEvent('order.updated', () => invalidate());
  useRealtimeEvent('order.closed', () => invalidate());
  useEffect(() => {
    if (reconnectCount > 0) invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnectCount]);
}

export function usePermissionsRealtimeSync(): void {
  const queryClient = useQueryClient();
  useRealtimeEvent('role.permissions.updated', () => {
    void queryClient.invalidateQueries({ queryKey: getAuthControllerMeQueryKey() });
  });
}
