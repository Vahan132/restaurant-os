import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  ReceiptItemCategory,
  ReceiptMeta,
  ReceiptReader,
} from '../../application/ports/receipt-reader.port';

/** Reads receipt header/footer/name fields (restaurant + settings + waiter + table). */
@Injectable()
export class PrismaReceiptReader implements ReceiptReader {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    restaurantId: string,
    waiterId: string | null,
    tableId: string | null,
  ): Promise<ReceiptMeta> {
    const [restaurant, settings, waiter, table] = await Promise.all([
      this.prisma.restaurant.findFirst({ where: { id: restaurantId } }),
      this.prisma.restaurantSettings.findUnique({ where: { restaurantId } }),
      waiterId
        ? this.prisma.user.findFirst({ where: { id: waiterId, restaurantId } })
        : Promise.resolve(null),
      tableId
        ? this.prisma.restaurantTable.findFirst({ where: { id: tableId, restaurantId } })
        : Promise.resolve(null),
    ]);

    return {
      restaurantName: restaurant?.name ?? '',
      address: settings?.address ?? null,
      phone: settings?.phone ?? null,
      footer: settings?.receiptFooter ?? null,
      servedByName: waiter?.fullName ?? null,
      tableName: table?.name ?? null,
    };
  }

  async itemCategories(
    restaurantId: string,
    menuItemIds: string[],
  ): Promise<Map<string, ReceiptItemCategory>> {
    const ids = [...new Set(menuItemIds)];
    if (ids.length === 0) return new Map();
    // Deleted items/categories still resolve: the slip must print for what was sold.
    const rows = await this.prisma.menuItem.findMany({
      where: { restaurantId, id: { in: ids } },
      select: { id: true, category: { select: { code: true, name: true, nameHy: true } } },
    });
    // The printed receipt is always Armenian, so prefer the Armenian name.
    return new Map(
      rows.map((r) => [
        r.id,
        { code: r.category.code, name: r.category.nameHy?.trim() || r.category.name },
      ]),
    );
  }
}
