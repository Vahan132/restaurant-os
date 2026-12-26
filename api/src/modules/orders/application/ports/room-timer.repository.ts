export const ROOM_TIMER_REPOSITORY = Symbol('RoomTimerRepository');

/** ROOMS-1: one timer run on a room. */
export interface RoomTimerRecord {
  id: string;
  restaurantId: string;
  branchId: string;
  tableId: string;
  orderId: string;
  startedAt: Date;
  startedById: string | null;
  stoppedAt: Date | null;
  hourlyRateAmount: number;
  graceMinutes: number;
  chargedHours: number | null;
  chargedAmount: number | null;
  orderItemId: string | null;
  discarded: boolean;
}

export interface RoomTimerRepository {
  /** Returns false when the room already has a running timer (unique index). */
  insert(
    t: Omit<
      RoomTimerRecord,
      'stoppedAt' | 'chargedHours' | 'chargedAmount' | 'orderItemId' | 'discarded'
    >,
  ): Promise<boolean>;
  findRunningByTable(restaurantId: string, tableId: string): Promise<RoomTimerRecord | null>;
  findRunningByOrder(restaurantId: string, orderId: string): Promise<RoomTimerRecord | null>;
  listRunning(restaurantId: string, branchId: string): Promise<RoomTimerRecord[]>;
  stop(
    id: string,
    input: {
      stoppedAt: Date;
      stoppedById: string | null;
      chargedHours: number | null;
      chargedAmount: number | null;
      orderItemId: string | null;
      discarded: boolean;
    },
  ): Promise<void>;
}
