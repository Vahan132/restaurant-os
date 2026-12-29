import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { ORDER_REPOSITORY, OrderRepository } from '../../domain/repositories/order.repository';
import { ReceiptResponse } from '../dto/responses';
import { NoRestaurantInScope, OrderNotFound } from '../application.errors';
import { RECEIPT_READER, ReceiptReader } from '../ports/receipt-reader.port';

export interface GetReceiptInput {
  restaurantId: string | null;
  branchId: string;
  orderId: string;
}

/** Build the structured receipt read model (auth). serviceFee its own line; NO tax. */
@Injectable()
export class GetReceiptUseCase implements UseCase<GetReceiptInput, ReceiptResponse> {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(RECEIPT_READER) private readonly receipts: ReceiptReader,
  ) {}

  async execute(input: GetReceiptInput): Promise<ReceiptResponse> {
    if (!input.restaurantId) {
      throw NoRestaurantInScope();
    }
    const order = await this.orders.findById(input.restaurantId, input.branchId, input.orderId);
    if (!order) {
      throw OrderNotFound();
    }
    const [meta, categories] = await Promise.all([
      this.receipts.get(input.restaurantId, order.waiterId, order.tableId),
      this.receipts.itemCategories(
        input.restaurantId,
        order.items.map((i) => i.menuItemId),
      ),
    ]);
    return ReceiptResponse.build(order, meta, categories);
  }
}
