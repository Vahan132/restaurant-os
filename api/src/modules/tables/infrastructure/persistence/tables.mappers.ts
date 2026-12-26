import { Prisma, Floor as PrismaFloor, RestaurantTable as PrismaTable } from '@prisma/client';
import { readStoredFloorLayout } from '../../domain/floor-layout';
import { Floor } from '../../domain/entities/floor';
import { RestaurantTable } from '../../domain/entities/restaurant-table';
import { TableKind, TableStatus, ZoneStatus } from '../../domain/enums';

export class FloorMapper {
  static toDomain(r: PrismaFloor): Floor {
    return Floor.reconstitute(r.id, {
      restaurantId: r.restaurantId,
      branchId: r.branchId,
      name: r.name,
      description: r.description,
      displayOrder: r.displayOrder,
      status: r.status as ZoneStatus,
      layout: readStoredFloorLayout(r.layout),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      deletedAt: r.deletedAt,
    });
  }

  /** Json? column: null must be written as Prisma.DbNull. */
  static layoutValue(f: Floor): Prisma.InputJsonValue | typeof Prisma.DbNull {
    return f.layout ? (f.layout as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
  }

  static toCreate(f: Floor) {
    return {
      id: f.id,
      restaurantId: f.restaurantId,
      branchId: f.branchId,
      name: f.name,
      description: f.description,
      displayOrder: f.displayOrder,
      status: f.status as ZoneStatus,
      layout: FloorMapper.layoutValue(f),
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
      deletedAt: f.deletedAt,
    };
  }

  static toUpdate(f: Floor) {
    return {
      name: f.name,
      description: f.description,
      displayOrder: f.displayOrder,
      status: f.status as ZoneStatus,
      layout: FloorMapper.layoutValue(f),
      updatedAt: f.updatedAt,
      deletedAt: f.deletedAt,
    };
  }
}

export class TableMapper {
  static toDomain(r: PrismaTable): RestaurantTable {
    return RestaurantTable.reconstitute(r.id, {
      restaurantId: r.restaurantId,
      branchId: r.branchId,
      floorId: r.floorId,
      name: r.name,
      seatCapacity: r.seatCapacity,
      status: r.status as TableStatus,
      qrIdentifier: r.qrIdentifier,
      kind: r.kind as TableKind,
      hourlyRateAmount: r.hourlyRateAmount,
      graceMinutes: r.graceMinutes,
      timeAdgCode: r.timeAdgCode,
      timeDep: r.timeDep,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      deletedAt: r.deletedAt,
    });
  }

  static toCreate(t: RestaurantTable) {
    return {
      id: t.id,
      restaurantId: t.restaurantId,
      branchId: t.branchId,
      floorId: t.floorId,
      name: t.name,
      seatCapacity: t.seatCapacity,
      status: t.status as TableStatus,
      qrIdentifier: t.qrIdentifier,
      ...TableMapper.room(t),
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      deletedAt: t.deletedAt,
    };
  }

  static toUpdate(t: RestaurantTable) {
    return {
      floorId: t.floorId,
      name: t.name,
      seatCapacity: t.seatCapacity,
      status: t.status as TableStatus,
      qrIdentifier: t.qrIdentifier,
      ...TableMapper.room(t),
      updatedAt: t.updatedAt,
      deletedAt: t.deletedAt,
    };
  }

  static room(t: RestaurantTable) {
    return {
      kind: t.kind,
      hourlyRateAmount: t.hourlyRateAmount,
      graceMinutes: t.graceMinutes,
      timeAdgCode: t.timeAdgCode,
      timeDep: t.timeDep,
    };
  }
}
