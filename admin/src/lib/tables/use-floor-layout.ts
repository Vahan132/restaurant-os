'use client';

import { useMutation } from '@tanstack/react-query';

import customInstance from '@/api/mutator';
import type { FloorResponse } from '@/api/generated/model';
import type { FloorLayout } from '@/lib/tables/floor-layout';

/** FLOOR-PLAN-1 — PUT /floors/:id/layout (hand-written until the client is regenerated). */
export function useSaveFloorLayout() {
  return useMutation({
    mutationFn: ({ floorId, layout }: { floorId: string; layout: FloorLayout | null }) =>
      customInstance<FloorResponse>({
        url: `/floors/${floorId}/layout`,
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        data: { layout },
      }),
  });
}
