import { OrderItemStatus, OrderStatus, OrderType } from '../enums';
import { InvalidOrderItemTransitionError, OrderItemNotFoundError } from '../orders.errors';
import { Order } from './order';
import { OrderItem } from './order-item';

function item(id: string, note: string | null = null): OrderItem {
  return OrderItem.create({
    id,
    restaurantId: 'r1',
    branchId: 'b1',
    orderId: 'order-1',
    menuItemId: `menu-${id}`,
    nameSnapshot: `Dish ${id}`,
    unitPriceAmount: 150000,
    preparationStation: 'KITCHEN',
    quantity: 1,
    note,
    modifiers: [],
  });
}

function sentOrder(...ids: string[]): Order {
  const order = Order.create({
    id: 'order-1',
    restaurantId: 'r1',
    branchId: 'b1',
    type: OrderType.DINE_IN,
    tableId: 't1',
    waiterId: 'u1',
    currency: 'AMD',
  });
  for (const id of ids) order.addItem(item(id), 0);
  order.sendToKitchen();
  order.pullDomainEvents();
  return order;
}

const statusOf = (order: Order, id: string) => order.items.find((i) => i.id === id)?.status;

describe('Order.markItemServed (per-item serving)', () => {
  it('serves one item and leaves the rest of the table as it was', () => {
    const order = sentOrder('a', 'b');
    order.markItemServed('a');
    expect(statusOf(order, 'a')).toBe(OrderItemStatus.SERVED);
    expect(statusOf(order, 'b')).toBe(OrderItemStatus.SENT);
    expect(order.status).toBe(OrderStatus.SENT_TO_KITCHEN);
  });

  it('turns the order SERVED when the last item is served', () => {
    const order = sentOrder('a', 'b');
    order.markItemServed('a');
    order.markItemServed('b');
    expect(order.status).toBe(OrderStatus.SERVED);
    expect(order.pullDomainEvents().map((e) => e.eventName)).toContain('orders.order.served');
  });

  it('keeps the order open while an unsent item is still on it', () => {
    const order = sentOrder('a');
    order.addItem(item('b'), 0);
    order.markItemServed('a');
    expect(order.status).toBe(OrderStatus.SENT_TO_KITCHEN);
  });

  it('ignores cancelled items when deciding the order is served', () => {
    const order = sentOrder('a', 'b');
    order.cancelItem('b', 'guest changed their mind', 0);
    order.markItemServed('a');
    expect(order.status).toBe(OrderStatus.SERVED);
  });

  it('refuses an item that is not sent yet, already served, or unknown', () => {
    const order = sentOrder('a');
    order.addItem(item('b'), 0);
    expect(() => order.markItemServed('b')).toThrow(InvalidOrderItemTransitionError);
    order.markItemServed('a');
    expect(() => order.markItemServed('a')).toThrow(InvalidOrderItemTransitionError);
    expect(() => order.markItemServed('nope')).toThrow(OrderItemNotFoundError);
  });

  it('lets a served table order another round', () => {
    const order = sentOrder('a');
    order.markItemServed('a');
    expect(order.status).toBe(OrderStatus.SERVED);
    order.addItem(item('b', 'no onions'), 0);
    order.sendToKitchen();
    expect(order.status).toBe(OrderStatus.SENT_TO_KITCHEN);
    expect(statusOf(order, 'b')).toBe(OrderItemStatus.SENT);
    expect(order.items.find((i) => i.id === 'b')?.note).toBe('no onions');
  });

  it('serving the whole order also marks its live items served', () => {
    const order = sentOrder('a', 'b');
    order.markServed();
    expect(statusOf(order, 'a')).toBe(OrderItemStatus.SERVED);
    expect(statusOf(order, 'b')).toBe(OrderItemStatus.SERVED);
  });
});
