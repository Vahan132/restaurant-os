import { Order } from '../../domain/entities/order';
import { OrderType } from '../../domain/enums';
import type { OrderRepository } from '../../domain/repositories/order.repository';
import type { RoomTimerRecord, RoomTimerRepository } from '../ports/room-timer.repository';
import type { OrdersRoomView, OrdersTableReader } from '../ports/table-reader.port';
import type { OrderSettingsReader } from '../ports/order-settings.reader';
import type { CreateOrderUseCase } from './create-order.usecase';
import { StartRoomTimerUseCase, StopRoomTimerUseCase } from './room-timers.usecases';
import type { DomainEventPublisher } from '../../../../shared/infrastructure/events/domain-event-publisher';

const ROOM: OrdersRoomView = {
  id: 'room-1',
  branchId: 'b1',
  name: 'VIP 1',
  isRoom: true,
  hourlyRateAmount: 5000,
  graceMinutes: 10,
  timeAdgCode: '5610',
  timeDep: '1',
};

function setup(opts: { room?: OrdersRoomView } = {}) {
  let n = 0;
  const ids = { generate: () => `id-${++n}` };
  const order = Order.create({
    id: 'order-1',
    restaurantId: 'r1',
    branchId: 'b1',
    type: OrderType.DINE_IN,
    tableId: 'room-1',
    waiterId: 'u1',
    currency: 'AMD',
  });
  const timers: RoomTimerRecord[] = [];
  const timerRepo: RoomTimerRepository = {
    insert: async (t) => {
      if (timers.some((x) => x.tableId === t.tableId && !x.stoppedAt)) return false;
      timers.push({
        ...t,
        stoppedAt: null,
        chargedHours: null,
        chargedAmount: null,
        orderItemId: null,
        discarded: false,
      });
      return true;
    },
    findRunningByTable: async (_r, tableId) =>
      timers.find((x) => x.tableId === tableId && !x.stoppedAt) ?? null,
    findRunningByOrder: async (_r, orderId) =>
      timers.find((x) => x.orderId === orderId && !x.stoppedAt) ?? null,
    listRunning: async () => timers.filter((x) => !x.stoppedAt),
    stop: async (id, input) => {
      Object.assign(
        timers.find((x) => x.id === id)!,
        input,
      );
    },
  };
  const orders = {
    findOpenByTable: jest.fn(async () => null),
    findById: jest.fn(async () => order),
    save: jest.fn(async () => undefined),
  } as unknown as OrderRepository;
  const tables = {
    getRoom: async () => opts.room ?? ROOM,
    getTableBranchId: async () => 'b1',
  } as OrdersTableReader;
  const settings = {
    get: async () => ({ serviceFeeRateBps: 0 }),
  } as unknown as OrderSettingsReader;
  const createOrder = { execute: jest.fn(async () => order) } as unknown as CreateOrderUseCase;
  const events = {
    publishFromAggregate: jest.fn(async () => undefined),
  } as unknown as DomainEventPublisher;
  const start = new StartRoomTimerUseCase(orders, tables, timerRepo, ids, createOrder);
  const stop = new StopRoomTimerUseCase(
    orders,
    tables,
    timerRepo,
    settings,
    ids,
    createOrder,
    events,
  );
  return { order, timers, start, stop, createOrder };
}

describe('room timers (ROOMS-1)', () => {
  const input = { restaurantId: 'r1', branchId: 'b1', tableId: 'room-1', userId: 'u1' };

  it('start opens the room tab and refuses a second running timer', async () => {
    const s = setup();
    const v = await s.start.execute(input);
    expect(v.orderId).toBe('order-1');
    expect(s.createOrder.execute).toHaveBeenCalledTimes(1);
    await expect(s.start.execute(input)).rejects.toMatchObject({
      response: { code: 'ROOM_TIMER_RUNNING' },
    });
  });

  it('stop adds a served "room time" line: hours x rate, with the fiscal codes', async () => {
    const s = setup();
    await s.start.execute(input);
    // 1 h 25 min ago, grace 10 → 2 hours
    s.timers[0]!.startedAt = new Date(Date.now() - 85 * 60_000);
    const v = await s.stop.execute(input);
    expect(v.hours).toBe(2);
    expect(v.amount).toBe(10000);
    const line = s.order.items.find((i) => i.menuItemId === 'room-time:room-1')!;
    expect(line.quantity).toBe(2);
    expect(line.unitPriceAmount).toBe(5000);
    expect(line.status).toBe('SERVED');
    expect(line.adgCode).toBe('5610');
    expect(line.dep).toBe('1');
    expect(s.order.totalAmount).toBe(10000);
    expect(s.timers[0]!.stoppedAt).not.toBeNull();
  });

  it('discard stops without charging', async () => {
    const s = setup();
    await s.start.execute(input);
    const v = await s.stop.execute({ ...input, discard: true });
    expect(v.discarded).toBe(true);
    expect(v.amount).toBe(0);
    expect(s.order.items).toHaveLength(0);
  });

  it('refuses a plain table', async () => {
    const s = setup({ room: { ...ROOM, isRoom: false, hourlyRateAmount: null } });
    await expect(s.start.execute(input)).rejects.toMatchObject({
      response: { code: 'NOT_A_ROOM' },
    });
  });
});
