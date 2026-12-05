import { Injectable } from '@nestjs/common';
import { createId } from '@paralleldrive/cuid2';
import { PreparationStation, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { BranchMenuSnapshot, CategoryRef } from '../../application/menu-import/menu-import.planner';
import { MenuImportBranchWrites, MenuImportStore } from '../../application/ports/menu-import.store';

/** MENU-UPLOAD-1 — Prisma side of the platform menu upload. */
@Injectable()
export class PrismaMenuImportStore implements MenuImportStore {
  constructor(private readonly prisma: PrismaService) {}

  findRestaurant(organizationId: string, restaurantId: string) {
    return this.prisma.restaurant.findFirst({
      where: { id: restaurantId, organizationId, deletedAt: null },
      select: { id: true, name: true, currency: true },
    });
  }

  listBranches(restaurantId: string) {
    return this.prisma.branch.findMany({
      where: { restaurantId, deletedAt: null },
      select: { id: true, name: true },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async loadBranchMenu(restaurantId: string, branchId: string): Promise<BranchMenuSnapshot> {
    const [categories, items] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { restaurantId, branchId },
        select: { id: true, code: true, name: true, displayOrder: true, deletedAt: true },
      }),
      this.prisma.menuItem.findMany({
        where: { restaurantId, branchId },
        select: {
          id: true,
          code: true,
          categoryId: true,
          name: true,
          description: true,
          nameHy: true,
          nameRu: true,
          nameEn: true,
          descriptionHy: true,
          descriptionRu: true,
          descriptionEn: true,
          priceAmount: true,
          preparationStation: true,
          prepTimeMinutes: true,
          adgCode: true,
          deletedAt: true,
        },
      }),
    ]);
    const liveCategoryIds = new Set(categories.filter((c) => !c.deletedAt).map((c) => c.id));
    return {
      categories: categories.filter((c) => !c.deletedAt).map(({ deletedAt: _d, ...c }) => c),
      // An item under a deleted category is not on the menu; leave it alone.
      items: items
        .filter((i) => !i.deletedAt && liveCategoryIds.has(i.categoryId))
        .map(({ deletedAt: _d, ...i }) => i),
      usedCategoryCodes: new Set(categories.map((c) => c.code)),
      usedItemCodes: new Set(items.map((i) => i.code)),
    };
  }

  async apply(restaurantId: string, branches: MenuImportBranchWrites[]): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        for (const b of branches) {
          const newCategoryIds = new Map<string, string>();
          for (const c of b.newCategories) {
            const id = createId();
            await tx.menuCategory.create({
              data: {
                id,
                restaurantId,
                branchId: b.branchId,
                code: c.code,
                name: c.name,
                displayOrder: c.displayOrder,
              },
            });
            newCategoryIds.set(c.code, id);
          }
          const categoryId = (ref: CategoryRef): string => {
            if ('id' in ref) return ref.id;
            const id = newCategoryIds.get(ref.newCode);
            if (!id) throw new Error(`MENU_IMPORT: unknown new category ${ref.newCode}`);
            return id;
          };

          for (const c of b.creates) {
            const { preparationStation, ...rest } = c.fields;
            await tx.menuItem.create({
              data: {
                ...rest,
                id: createId(),
                restaurantId,
                branchId: b.branchId,
                code: c.code,
                categoryId: categoryId(c.category),
                ...(preparationStation
                  ? { preparationStation: preparationStation as PreparationStation }
                  : {}),
              },
            });
          }

          for (const u of b.updates) {
            const { preparationStation, ...rest } = u.fields;
            const data: Prisma.MenuItemUncheckedUpdateInput = { ...rest };
            if (preparationStation)
              data.preparationStation = preparationStation as PreparationStation;
            if (u.category) data.categoryId = categoryId(u.category);
            await tx.menuItem.update({ where: { id: u.id }, data });
          }
        }
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  }
}
