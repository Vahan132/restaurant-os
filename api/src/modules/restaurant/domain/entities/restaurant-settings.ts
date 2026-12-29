import { AggregateRoot } from '../../../../shared/domain/aggregate-root';
import { InvalidRateError, InvalidReceiptPrinterConfigError } from '../restaurant.errors';

export interface OpeningHour {
  day: number; // 0-6
  open: string; // "HH:mm"
  close: string; // "HH:mm"
  closed: boolean;
}

/**
 * USB / SERIAL: the till's browser talks to the printer itself (WebUSB / Web
 * Serial). AGENT (PRINT-2): the POS hands the receipt to the ArtRestOS print
 * agent installed on the Windows till, which prints on a Windows printer.
 */
export const RECEIPT_PRINTER_CONNECTIONS = ['USB', 'SERIAL', 'AGENT'] as const;
export type ReceiptPrinterConnection = (typeof RECEIPT_PRINTER_CONNECTIONS)[number];
export const RECEIPT_PRINTER_PAPER_WIDTHS_MM = [58, 80] as const;
export const RECEIPT_PRINTER_BAUD_RATES = [9600, 19200, 38400, 57600, 115200] as const;
export const MAX_CATEGORY_SLIP_CODES = 200;

export interface RestaurantSettingsProps {
  restaurantId: string;
  logoUrl: string | null;
  /** MEDIA-1: object-storage key when the logo was uploaded (null for URL-paste). */
  logoKey: string | null;
  phone: string | null;
  address: string | null;
  taxRateBps: number;
  serviceFeeRateBps: number;
  receiptFooter: string | null;
  openingHours: OpeningHour[] | null;
  allowDiscounts: boolean;
  allowOrderCancellation: boolean;
  requireApprovalForCancellation: boolean;
  requireApprovalForDiscount: boolean;
  enableReservations: boolean;
  enableKds: boolean;
  allowManualTableStatus: boolean;
  enableQrMenu: boolean;
  enableCustomerOrdering: boolean;
  /** 3A: when false (default), admin/manager email login must be device-anchored. */
  allowUnanchoredAdminLogin: boolean;
  /**
   * PRICE-1: show the fraction part of prices (1,500.00) in every app. Off by
   * default — prices show as whole amounts (1,500). Display only: amounts are
   * always stored in minor units.
   */
  showPriceDecimals: boolean;
  /**
   * PRINT-1: the POS prints receipts straight to a thermal printer paired in the
   * till's browser (no print dialog). Off ⇒ the browser print dialog is used.
   */
  receiptPrinterEnabled: boolean;
  receiptPrinterConnection: ReceiptPrinterConnection;
  receiptPrinterPaperWidthMm: number;
  /** Serial connection only. */
  receiptPrinterBaudRate: number;
  /** Print the receipt automatically when a bill is closed. */
  receiptPrinterAutoPrint: boolean;
  receiptPrinterCutPaper: boolean;
  /** Kick the cash drawer when a receipt with a cash payment prints. */
  receiptPrinterOpenDrawer: boolean;
  /**
   * PRINT-2: after the receipt, print one small slip per menu category — the
   * customer hands each slip over to collect that part of the order.
   */
  receiptPrinterCategorySlips: boolean;
  /** MenuCategory codes that get a slip (same across branches). Empty = all. */
  receiptPrinterCategorySlipCodes: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UpdateRestaurantSettingsInput {
  logoUrl?: string | null;
  /** MEDIA-1: uploaded object key (finalize). Non-empty overrides logoUrl. */
  logoKey?: string | null;
  phone?: string | null;
  address?: string | null;
  taxRateBps?: number;
  serviceFeeRateBps?: number;
  receiptFooter?: string | null;
  openingHours?: OpeningHour[] | null;
  allowDiscounts?: boolean;
  allowOrderCancellation?: boolean;
  requireApprovalForCancellation?: boolean;
  requireApprovalForDiscount?: boolean;
  enableReservations?: boolean;
  enableKds?: boolean;
  allowManualTableStatus?: boolean;
  enableQrMenu?: boolean;
  enableCustomerOrdering?: boolean;
  allowUnanchoredAdminLogin?: boolean;
  showPriceDecimals?: boolean;
  receiptPrinterEnabled?: boolean;
  receiptPrinterConnection?: ReceiptPrinterConnection;
  receiptPrinterPaperWidthMm?: number;
  receiptPrinterBaudRate?: number;
  receiptPrinterAutoPrint?: boolean;
  receiptPrinterCutPaper?: boolean;
  receiptPrinterOpenDrawer?: boolean;
  receiptPrinterCategorySlips?: boolean;
  receiptPrinterCategorySlipCodes?: string[];
}

/** RestaurantSettings aggregate (1:1 with Restaurant). Rates are basis points. */
export class RestaurantSettings extends AggregateRoot<string> {
  private props: RestaurantSettingsProps;

  private constructor(id: string, props: RestaurantSettingsProps) {
    super(id);
    this.props = props;
  }

  static reconstitute(id: string, props: RestaurantSettingsProps): RestaurantSettings {
    return new RestaurantSettings(id, props);
  }

  get restaurantId(): string {
    return this.props.restaurantId;
  }
  get snapshot(): Readonly<RestaurantSettingsProps> {
    return this.props;
  }

  private static assertBps(value: number, field: string): void {
    if (!Number.isInteger(value) || value < 0) {
      throw new InvalidRateError(field);
    }
  }

  updateSettings(input: UpdateRestaurantSettingsInput): void {
    if (input.taxRateBps !== undefined) {
      RestaurantSettings.assertBps(input.taxRateBps, 'taxRateBps');
      this.props.taxRateBps = input.taxRateBps;
    }
    if (input.serviceFeeRateBps !== undefined) {
      RestaurantSettings.assertBps(input.serviceFeeRateBps, 'serviceFeeRateBps');
      this.props.serviceFeeRateBps = input.serviceFeeRateBps;
    }
    if (input.logoUrl !== undefined) this.props.logoUrl = input.logoUrl;
    if (input.logoKey !== undefined) this.props.logoKey = input.logoKey;
    if (input.phone !== undefined) this.props.phone = input.phone;
    if (input.address !== undefined) this.props.address = input.address;
    if (input.receiptFooter !== undefined) this.props.receiptFooter = input.receiptFooter;
    if (input.openingHours !== undefined) this.props.openingHours = input.openingHours;
    if (input.allowDiscounts !== undefined) this.props.allowDiscounts = input.allowDiscounts;
    if (input.allowOrderCancellation !== undefined)
      this.props.allowOrderCancellation = input.allowOrderCancellation;
    if (input.requireApprovalForCancellation !== undefined)
      this.props.requireApprovalForCancellation = input.requireApprovalForCancellation;
    if (input.requireApprovalForDiscount !== undefined)
      this.props.requireApprovalForDiscount = input.requireApprovalForDiscount;
    if (input.enableReservations !== undefined)
      this.props.enableReservations = input.enableReservations;
    if (input.enableKds !== undefined) this.props.enableKds = input.enableKds;
    if (input.allowManualTableStatus !== undefined)
      this.props.allowManualTableStatus = input.allowManualTableStatus;
    if (input.enableQrMenu !== undefined) this.props.enableQrMenu = input.enableQrMenu;
    if (input.enableCustomerOrdering !== undefined)
      this.props.enableCustomerOrdering = input.enableCustomerOrdering;
    if (input.allowUnanchoredAdminLogin !== undefined)
      this.props.allowUnanchoredAdminLogin = input.allowUnanchoredAdminLogin;
    if (input.showPriceDecimals !== undefined)
      this.props.showPriceDecimals = input.showPriceDecimals;
    if (input.receiptPrinterEnabled !== undefined)
      this.props.receiptPrinterEnabled = input.receiptPrinterEnabled;
    if (input.receiptPrinterConnection !== undefined) {
      if (!RECEIPT_PRINTER_CONNECTIONS.includes(input.receiptPrinterConnection)) {
        throw new InvalidReceiptPrinterConfigError('receiptPrinterConnection');
      }
      this.props.receiptPrinterConnection = input.receiptPrinterConnection;
    }
    if (input.receiptPrinterPaperWidthMm !== undefined) {
      if (
        !(RECEIPT_PRINTER_PAPER_WIDTHS_MM as readonly number[]).includes(
          input.receiptPrinterPaperWidthMm,
        )
      ) {
        throw new InvalidReceiptPrinterConfigError('receiptPrinterPaperWidthMm');
      }
      this.props.receiptPrinterPaperWidthMm = input.receiptPrinterPaperWidthMm;
    }
    if (input.receiptPrinterBaudRate !== undefined) {
      if (
        !(RECEIPT_PRINTER_BAUD_RATES as readonly number[]).includes(input.receiptPrinterBaudRate)
      ) {
        throw new InvalidReceiptPrinterConfigError('receiptPrinterBaudRate');
      }
      this.props.receiptPrinterBaudRate = input.receiptPrinterBaudRate;
    }
    if (input.receiptPrinterAutoPrint !== undefined)
      this.props.receiptPrinterAutoPrint = input.receiptPrinterAutoPrint;
    if (input.receiptPrinterCutPaper !== undefined)
      this.props.receiptPrinterCutPaper = input.receiptPrinterCutPaper;
    if (input.receiptPrinterOpenDrawer !== undefined)
      this.props.receiptPrinterOpenDrawer = input.receiptPrinterOpenDrawer;
    if (input.receiptPrinterCategorySlips !== undefined)
      this.props.receiptPrinterCategorySlips = input.receiptPrinterCategorySlips;
    if (input.receiptPrinterCategorySlipCodes !== undefined) {
      const codes = input.receiptPrinterCategorySlipCodes.map((c) => c.trim());
      if (codes.length > MAX_CATEGORY_SLIP_CODES || codes.some((c) => !c)) {
        throw new InvalidReceiptPrinterConfigError('receiptPrinterCategorySlipCodes');
      }
      this.props.receiptPrinterCategorySlipCodes = [...new Set(codes)];
    }
    // Keep stored state honest: customer ordering requires the public QR menu.
    if (this.props.enableCustomerOrdering && !this.props.enableQrMenu) {
      this.props.enableCustomerOrdering = false;
    }
    this.props.updatedAt = new Date();
  }
}
