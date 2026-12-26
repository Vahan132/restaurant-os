import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { DomainEventPublisher } from '../../../../shared/infrastructure/events/domain-event-publisher';
import { Order } from '../../domain/entities/order';
import { ORDER_REPOSITORY, OrderRepository } from '../../domain/repositories/order.repository';
import { NoRestaurantInScope, OrderNotFound } from '../application.errors';

export interface MarkOrderItemServedInput {
  restaurantId: string | null;
  branchId: string;
  orderId: string;
  itemId: string;
}

/**
 * Serve ONE item of an order (SENT/PREPARING/READY -> SERVED). The order turns
 * SERVED by itself once nothing is left to send or serve.
 */
@Injectable()
export class MarkOrderItemServedUseCase implements UseCase<MarkOrderItemServedInput, Order> {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    private readonly events: DomainEventPublisher,
  ) {}

  async execute(input: MarkOrderItemServedInput): Promise<Order> {
    if (!input.restaurantId) {
      throw NoRestaurantInScope();
    }
    const order = await this.orders.findById(input.restaurantId, input.branchId, input.orderId);
    if (!order) {
      throw OrderNotFound();
    }
    order.markItemServed(input.itemId);
    await this.orders.save(order);
    await this.events.publishFromAggregate(order);
    return order;
  }
}
