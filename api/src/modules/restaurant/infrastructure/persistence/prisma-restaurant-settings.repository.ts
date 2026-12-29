import { Injectable } from '@nestjs/common';
import { RestaurantSettings as PrismaSettings } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  OpeningHour,
  ReceiptPrinterConnection,
  RestaurantSettings,
} from '../../domain/entities/restaurant-settings';
import { RestaurantSettingsRepository } from '../../domain/repositories/restaurant-settings.repository';

@Injectable()
export class PrismaRestaurantSettingsRepository implements RestaurantSettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByRestaurantId(restaurantId: string): Promise<RestaurantSettings | null> {
    const r = await this.prisma.restaurantSettings.findUnique({ where: { restaurantId } });
    return r ? this.toDomain(r) : null;
  }

  async update(settings: RestaurantSettings): Promise<void> {
    const p = settings.snapshot;
    await this.prisma.restaurantSettings.update({
      where: { restaurantId: p.restaurantId },
      data: {
        logoUrl: p.logoUrl,
        logoKey: p.logoKey,
        phone: p.phone,
        address: p.address,
        taxRateBps: p.taxRateBps,
        serviceFeeRateBps: p.serviceFeeRateBps,
        receiptFooter: p.receiptFooter,
        openingHours: p.openingHours === null ? undefined : (p.openingHours as unknown as object),
        allowDiscounts: p.allowDiscounts,
        allowOrderCancellation: p.allowOrderCancellation,
        requireApprovalForCancellation: p.requireApprovalForCancellation,
        requireApprovalForDiscount: p.requireApprovalForDiscount,
        enableReservations: p.enableReservations,
        enableKds: p.enableKds,
        allowManualTableStatus: p.allowManualTableStatus,
        enableQrMenu: p.enableQrMenu,
        enableCustomerOrdering: p.enableCustomerOrdering,
        allowUnanchoredAdminLogin: p.allowUnanchoredAdminLogin,
        showPriceDecimals: p.showPriceDecimals,
        receiptPrinterEnabled: p.receiptPrinterEnabled,
        receiptPrinterConnection: p.receiptPrinterConnection,
        receiptPrinterPaperWidthMm: p.receiptPrinterPaperWidthMm,
        receiptPrinterBaudRate: p.receiptPrinterBaudRate,
        receiptPrinterAutoPrint: p.receiptPrinterAutoPrint,
        receiptPrinterCutPaper: p.receiptPrinterCutPaper,
        receiptPrinterOpenDrawer: p.receiptPrinterOpenDrawer,
        receiptPrinterCategorySlips: p.receiptPrinterCategorySlips,
        receiptPrinterCategorySlipCodes: p.receiptPrinterCategorySlipCodes,
        updatedAt: p.updatedAt,
      },
    });
  }

  private toDomain(r: PrismaSettings): RestaurantSettings {
    return RestaurantSettings.reconstitute(r.id, {
      restaurantId: r.restaurantId,
      logoUrl: r.logoUrl,
      logoKey: r.logoKey,
      phone: r.phone,
      address: r.address,
      taxRateBps: r.taxRateBps,
      serviceFeeRateBps: r.serviceFeeRateBps,
      receiptFooter: r.receiptFooter,
      openingHours: (r.openingHours as unknown as OpeningHour[] | null) ?? null,
      allowDiscounts: r.allowDiscounts,
      allowOrderCancellation: r.allowOrderCancellation,
      requireApprovalForCancellation: r.requireApprovalForCancellation,
      requireApprovalForDiscount: r.requireApprovalForDiscount,
      enableReservations: r.enableReservations,
      enableKds: r.enableKds,
      allowManualTableStatus: r.allowManualTableStatus,
      enableQrMenu: r.enableQrMenu,
      enableCustomerOrdering: r.enableCustomerOrdering,
      allowUnanchoredAdminLogin: r.allowUnanchoredAdminLogin,
      showPriceDecimals: r.showPriceDecimals,
      receiptPrinterEnabled: r.receiptPrinterEnabled,
      receiptPrinterConnection: r.receiptPrinterConnection as ReceiptPrinterConnection,
      receiptPrinterPaperWidthMm: r.receiptPrinterPaperWidthMm,
      receiptPrinterBaudRate: r.receiptPrinterBaudRate,
      receiptPrinterAutoPrint: r.receiptPrinterAutoPrint,
      receiptPrinterCutPaper: r.receiptPrinterCutPaper,
      receiptPrinterOpenDrawer: r.receiptPrinterOpenDrawer,
      receiptPrinterCategorySlips: r.receiptPrinterCategorySlips,
      receiptPrinterCategorySlipCodes: r.receiptPrinterCategorySlipCodes,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    });
  }
}
