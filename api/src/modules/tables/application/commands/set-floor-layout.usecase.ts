import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { Floor } from '../../domain/entities/floor';
import { normalizeFloorLayout } from '../../domain/floor-layout';
import { FLOOR_REPOSITORY, FloorRepository } from '../../domain/repositories/floor.repository';
import {
  RESTAURANT_TABLE_REPOSITORY,
  RestaurantTableRepository,
} from '../../domain/repositories/restaurant-table.repository';
import { FloorNotFound, NoRestaurantInScope } from '../application.errors';

export interface SetFloorLayoutInput {
  restaurantId: string | null;
  branchId: string;
  floorId: string;
  /** Untrusted editor payload; null clears the plan. */
  layout: unknown;
}

/**
 * FLOOR-PLAN-1 — save the room plan drawn in Admin. Validates the shape and
 * drops positions of tables that are no longer on this floor.
 */
@Injectable()
export class SetFloorLayoutUseCase implements UseCase<SetFloorLayoutInput, Floor> {
  constructor(
    @Inject(FLOOR_REPOSITORY) private readonly floors: FloorRepository,
    @Inject(RESTAURANT_TABLE_REPOSITORY) private readonly tables: RestaurantTableRepository,
  ) {}

  async execute(input: SetFloorLayoutInput): Promise<Floor> {
    if (!input.restaurantId) {
      throw NoRestaurantInScope();
    }
    const floor = await this.floors.findById(input.restaurantId, input.branchId, input.floorId);
    if (!floor) {
      throw FloorNotFound();
    }
    if (input.layout === null || input.layout === undefined) {
      floor.setLayout(null);
    } else {
      const onFloor = await this.tables.list({
        restaurantId: input.restaurantId,
        branchId: input.branchId,
        floorId: floor.id,
      });
      floor.setLayout(normalizeFloorLayout(input.layout, new Set(onFloor.map((t) => t.id))));
    }
    await this.floors.update(floor);
    return floor;
  }
}
