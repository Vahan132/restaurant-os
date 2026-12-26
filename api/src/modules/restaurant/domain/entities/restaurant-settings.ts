import { AggregateRoot } from '../../../../shared/domain/aggregate-root';
import { InvalidRateError } from '../restaurant.errors';

export interface OpeningHour {
  day: number; // 0-6
  open: string; // "HH:mm"
  close: string; // "HH:mm"
  closed: boolean;
}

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
    // Keep stored state honest: customer ordering requires the public QR menu.
    if (this.props.enableCustomerOrdering && !this.props.enableQrMenu) {
      this.props.enableCustomerOrdering = false;
    }
    this.props.updatedAt = new Date();
  }
}
