import { FloorLayout } from '../../domain/floor-layout';
import { ApiProperty } from '@nestjs/swagger';
import { Floor } from '../../domain/entities/floor';
import { RestaurantTable } from '../../domain/entities/restaurant-table';

export class FloorResponse {
  @ApiProperty() id!: string;
  @ApiProperty() restaurantId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() displayOrder!: number;
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] }) status!: string;
  /** FLOOR-PLAN-1: room plan (cm), null until drawn. */
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true })
  layout!: FloorLayout | null;

  static from(f: Floor): FloorResponse {
    return {
      id: f.id,
      restaurantId: f.restaurantId,
      branchId: f.branchId,
      name: f.name,
      description: f.description,
      displayOrder: f.displayOrder,
      status: f.status,
      layout: f.layout,
    };
  }
}

export class TableResponse {
  @ApiProperty() id!: string;
  @ApiProperty() restaurantId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() floorId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() seatCapacity!: number;
  @ApiProperty({ enum: ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'DISABLED'] })
  status!: string;
  @ApiProperty({ nullable: true, type: String }) qrIdentifier!: string | null;
  @ApiProperty({ enum: ['TABLE', 'ROOM'] }) kind!: string;
  @ApiProperty({ nullable: true, type: Number, description: 'ROOM: minor units per started hour.' })
  hourlyRateAmount!: number | null;
  @ApiProperty() graceMinutes!: number;
  @ApiProperty({ nullable: true, type: String }) timeAdgCode!: string | null;
  @ApiProperty({ nullable: true, type: String }) timeDep!: string | null;

  static from(t: RestaurantTable): TableResponse {
    return {
      id: t.id,
      restaurantId: t.restaurantId,
      branchId: t.branchId,
      floorId: t.floorId,
      name: t.name,
      seatCapacity: t.seatCapacity,
      status: t.status,
      qrIdentifier: t.qrIdentifier,
      kind: t.kind,
      hourlyRateAmount: t.hourlyRateAmount,
      graceMinutes: t.graceMinutes,
      timeAdgCode: t.timeAdgCode,
      timeDep: t.timeDep,
    };
  }
}
