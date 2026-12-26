import { FloorLayout } from '../../domain/floor-layout';

export const FLOOR_PLAN_READER = Symbol('FloorPlanReader');

export interface FloorPlanTable {
  id: string;
  name: string;
  seatCapacity: number;
  status: string;
  qrIdentifier: string | null;
  /** ROOMS-1 */
  kind: string;
  hourlyRateAmount: number | null;
  graceMinutes: number;
}

export interface FloorPlanFloor {
  id: string;
  name: string;
  description: string | null;
  displayOrder: number;
  /** FLOOR-PLAN-1: room plan, null until drawn in admin. */
  layout: FloorLayout | null;
  tables: FloorPlanTable[];
}

/**
 * Read model for POS/admin floor view: ACTIVE floors (ordered) -> their tables
 * with current status. INACTIVE floors + soft-deleted rows are excluded.
 */
export interface FloorPlanReader {
  getFloorPlan(restaurantId: string, branchId: string): Promise<FloorPlanFloor[]>;
}
