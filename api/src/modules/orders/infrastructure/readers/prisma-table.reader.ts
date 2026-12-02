import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { OrdersRoomView, OrdersTableReader } from '../../application/ports/table-reader.port';

/** Reads a table's branch (orders module's view of the tables context). */
@Injectable()
export class PrismaOrdersTableReader implements OrdersTableReader {
  constructor(private readonly prisma: PrismaService) {}

  async getTableBranchId(restaurantId: string, tableId: string): Promise<string | null> {
    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, restaurantId, deletedAt: null },
      select: { branchId: true },
    });
    return table ? table.branchId : null;
  }

  async getRoom(restaurantId: string, tableId: string): Promise<OrdersRoomView | null> {
    const t = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, restaurantId, deletedAt: null },
      select: {
        id: true,
        branchId: true,
        name: true,
        kind: true,
        hourlyRateAmount: true,
        graceMinutes: true,
        timeAdgCode: true,
        timeDep: true,
      },
    });
    if (!t) return null;
    return {
      id: t.id,
      branchId: t.branchId,
      name: t.name,
      isRoom: t.kind === 'ROOM',
      hourlyRateAmount: t.hourlyRateAmount,
      graceMinutes: t.graceMinutes,
      timeAdgCode: t.timeAdgCode,
      timeDep: t.timeDep,
    };
  }
}
