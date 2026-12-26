export const REPORTS_QUERY = Symbol('ReportsQuery');

export interface TopItem {
  menuItemId: string;
  name: string;
  quantity: number;
}
export interface RecentOrder {
  orderId: string;
  orderNumber: number;
  tableName: string | null;
  totalAmount: number;
  status: string;
}
export interface DashboardData {
  todaysRevenueAmount: number;
  ordersToday: number;
  openOrders: number;
  occupiedTables: number;
  topItemsToday: TopItem[];
  recentOrders: RecentOrder[];
}
export interface SalesSummaryData {
  totalRevenueAmount: number;
  closedOrderCount: number;
  averageOrderValueAmount: number;
  totalDiscountAmount: number;
  cancelledOrderCount: number;
  cancelledOrderValueAmount: number;
}
export interface TimeSeriesBucket {
  bucket: string;
  revenueAmount: number;
  orderCount: number;
}
export interface PaymentMethodRow {
  method: string;
  amount: number;
  /** Number of ACTIVE payments recorded with this method. */
  paymentCount: number;
}

/**
 * One branch's payment-method breakdown for a single business day — the cashier
 * shift report. Same basis as the restaurant-wide report (ACTIVE payments on
 * orders CLOSED in the window), narrowed to one branch.
 */
export interface BranchPaymentMethodsData {
  rows: PaymentMethodRow[];
  totalAmount: number;
  paymentCount: number;
  /** Closed orders at this branch in the window that carry at least one payment. */
  orderCount: number;
  /** Cash taken in the window (the CASH row; 0 when there is none). */
  cashAmount: number;
  /** Expenses recorded at this branch in the window (paid out of the till). */
  expensesAmount: number;
  /** What should be left in the cash drawer: cashAmount - expensesAmount. */
  cashLeftAmount: number;
}
export interface WaiterRow {
  waiterId: string;
  waiterName: string | null;
  revenueAmount: number;
  orderCount: number;
}
export interface TableRow {
  tableId: string | null;
  tableName: string | null;
  revenueAmount: number;
  orderCount: number;
}
export interface ItemRow {
  menuItemId: string;
  name: string;
  /** Menu category (the "Group" column of the sales report). */
  categoryId: string | null;
  categoryName: string | null;
  quantity: number;
  revenueAmount: number;
  /**
   * Cost price of what was sold (minor units): the FIFO cost actually deducted
   * from stock for these order lines (net of reversals). Lines with no stock
   * movement fall back to the dish's current recipe cost x qty.
   */
  costAmount: number;
  /** revenue - cost. */
  grossProfitAmount: number;
  /** True when part of the cost came from the recipe estimate (no ledger cost). */
  costEstimated: boolean;
}
export interface DiscountsData {
  totalDiscountAmount: number;
  orders: { orderId: string; orderNumber: number; discountAmount: number }[];
}
export interface CancellationsData {
  cancelledOrders: {
    orderId: string;
    orderNumber: number;
    totalAmount: number;
    reason: string | null;
  }[];
  cancelledItems: {
    orderItemId: string;
    orderId: string;
    name: string;
    quantity: number;
    lineTotalAmount: number;
    reason: string | null;
  }[];
}

/**
 * Read-side query port for reports. Implemented in infrastructure using
 * PrismaService directly (allowed for the read model — no aggregate/repository).
 * Computed on-the-fly from CLOSED orders/payments; written so the JS aggregation
 * can later be swapped for SQL date_trunc / precomputed daily aggregates.
 */
export interface ReportsQuery {
  /** Restaurant IANA timezone (for day boundaries + buckets). */
  timezone(restaurantId: string): Promise<string>;
  dashboard(restaurantId: string, dayStart: Date, dayEnd: Date): Promise<DashboardData>;
  /**
   * BR-REPORTS-1: every range query takes an optional `branchIds` filter
   * (orders by their branch). Omitted = restaurant-wide.
   */
  salesSummary(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<SalesSummaryData>;
  salesTimeSeries(
    restaurantId: string,
    from: Date,
    to: Date,
    groupBy: 'hour' | 'day' | 'week' | 'month',
    timeZone: string,
    branchIds?: string[],
  ): Promise<TimeSeriesBucket[]>;
  salesByPaymentMethod(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<PaymentMethodRow[]>;
  branchPaymentMethods(
    restaurantId: string,
    branchId: string,
    from: Date,
    to: Date,
  ): Promise<BranchPaymentMethodsData>;
  salesByWaiter(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<WaiterRow[]>;
  salesByTable(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<TableRow[]>;
  salesByItem(restaurantId: string, from: Date, to: Date, branchIds?: string[]): Promise<ItemRow[]>;
  discounts(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<DiscountsData>;
  cancellations(
    restaurantId: string,
    from: Date,
    to: Date,
    branchIds?: string[],
  ): Promise<CancellationsData>;
}
