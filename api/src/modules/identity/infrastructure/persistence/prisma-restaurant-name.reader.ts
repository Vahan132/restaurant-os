import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { RestaurantNameReader } from '../../application/ports/restaurant-name.reader';

@Injectable()
export class PrismaRestaurantNameReader implements RestaurantNameReader {
  constructor(private readonly prisma: PrismaService) {}

  async nameOf(restaurantId: string): Promise<string | null> {
    const r = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true },
    });
    return r?.name ?? null;
  }
}
