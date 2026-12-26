import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  RoomTimerRecord,
  RoomTimerRepository,
} from '../../application/ports/room-timer.repository';

/** ROOMS-1 — room_timers persistence. */
@Injectable()
export class PrismaRoomTimerRepository implements RoomTimerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async insert(
    t: Omit<
      RoomTimerRecord,
      'stoppedAt' | 'chargedHours' | 'chargedAmount' | 'orderItemId' | 'discarded'
    >,
  ): Promise<boolean> {
    try {
      await this.prisma.roomTimer.create({ data: { ...t } });
      return true;
    } catch (e) {
      // Partial unique index: one running timer per room.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
      throw e;
    }
  }

  findRunningByTable(restaurantId: string, tableId: string): Promise<RoomTimerRecord | null> {
    return this.prisma.roomTimer.findFirst({ where: { restaurantId, tableId, stoppedAt: null } });
  }

  findRunningByOrder(restaurantId: string, orderId: string): Promise<RoomTimerRecord | null> {
    return this.prisma.roomTimer.findFirst({ where: { restaurantId, orderId, stoppedAt: null } });
  }

  listRunning(restaurantId: string, branchId: string): Promise<RoomTimerRecord[]> {
    return this.prisma.roomTimer.findMany({
      where: { restaurantId, branchId, stoppedAt: null },
      orderBy: { startedAt: 'asc' },
    });
  }

  async stop(
    id: string,
    input: {
      stoppedAt: Date;
      stoppedById: string | null;
      chargedHours: number | null;
      chargedAmount: number | null;
      orderItemId: string | null;
      discarded: boolean;
    },
  ): Promise<void> {
    await this.prisma.roomTimer.update({ where: { id }, data: input });
  }
}
