import { Inject, Injectable } from '@nestjs/common';
import { DomainEventPublisher } from '../../../../shared/infrastructure/events/domain-event-publisher';
import { ID_GENERATOR, IdGenerator } from '../../../identity/application/ports/id-generator';
import { Order } from '../../domain/entities/order';
import { OrderItem } from '../../domain/entities/order-item';
import { OrderType } from '../../domain/enums';
import { ORDER_REPOSITORY, OrderRepository } from '../../domain/repositories/order.repository';
import { chargedRoomHours, roomTimeAmount, roomTimeMenuItemId } from '../../domain/room-time';
import {
  CrossBranchReference,
  NoRestaurantInScope,
  NotARoom,
  RoomTimerAlreadyRunning,
  RoomTimerNotRunning,
  TableNotInRestaurant,
} from '../application.errors';
import { ORDER_SETTINGS_READER, OrderSettingsReader } from '../ports/order-settings.reader';
import {
  ROOM_TIMER_REPOSITORY,
  RoomTimerRecord,
  RoomTimerRepository,
} from '../ports/room-timer.repository';
import { ORDERS_TABLE_READER, OrdersRoomView, OrdersTableReader } from '../ports/table-reader.port';
import { CreateOrderUseCase } from './create-order.usecase';

/** Live view of a running (or just stopped) room timer. */
export interface RoomTimerView {
  id: string;
  tableId: string;
  orderId: string;
  startedAt: Date;
  stoppedAt: Date | null;
  hourlyRateAmount: number;
  graceMinutes: number;
  /** Hours charged so far (running) or charged (stopped). */
  hours: number;
  amount: number;
  discarded: boolean;
}

export function toRoomTimerView(t: RoomTimerRecord, now: Date = new Date()): RoomTimerView {
  const end = t.stoppedAt ?? now;
  const hours = t.chargedHours ?? chargedRoomHours(t.startedAt, end, t.graceMinutes);
  return {
    id: t.id,
    tableId: t.tableId,
    orderId: t.orderId,
    startedAt: t.startedAt,
    stoppedAt: t.stoppedAt,
    hourlyRateAmount: t.hourlyRateAmount,
    graceMinutes: t.graceMinutes,
    hours: t.discarded ? 0 : hours,
    amount: t.discarded ? 0 : (t.chargedAmount ?? roomTimeAmount(hours, t.hourlyRateAmount)),
    discarded: t.discarded,
  };
}

interface RoomTimerInput {
  restaurantId: string | null;
  branchId: string;
  tableId: string;
  userId: string;
}

/** Shared room lookup + validation. */
async function loadRoom(
  tables: OrdersTableReader,
  restaurantId: string,
  branchId: string,
  tableId: string,
): Promise<OrdersRoomView> {
  const room = await tables.getRoom(restaurantId, tableId);
  if (!room) throw TableNotInRestaurant();
  if (room.branchId !== branchId) throw CrossBranchReference('Room belongs to a different branch.');
  if (!room.isRoom || room.hourlyRateAmount === null) throw NotARoom();
  return room;
}

/**
 * ROOMS-1 — start the clock on a room. Uses the room's open order (the tab) or
 * opens one, so food and drinks ordered in the room land on the same bill.
 */
@Injectable()
export class StartRoomTimerUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(ORDERS_TABLE_READER) private readonly tables: OrdersTableReader,
    @Inject(ROOM_TIMER_REPOSITORY) private readonly timers: RoomTimerRepository,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    private readonly createOrder: CreateOrderUseCase,
  ) {}

  async execute(input: RoomTimerInput): Promise<RoomTimerView> {
    if (!input.restaurantId) throw NoRestaurantInScope();
    const room = await loadRoom(this.tables, input.restaurantId, input.branchId, input.tableId);
    if (await this.timers.findRunningByTable(input.restaurantId, room.id)) {
      throw RoomTimerAlreadyRunning();
    }
    const open = await this.orders.findOpenByTable(input.restaurantId, input.branchId, room.id);
    const order =
      open ??
      (await this.createOrder.execute({
        restaurantId: input.restaurantId,
        branchId: input.branchId,
        waiterId: input.userId,
        type: OrderType.DINE_IN,
        tableId: room.id,
      }));
    const record = {
      id: this.ids.generate(),
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      tableId: room.id,
      orderId: order.id,
      startedAt: new Date(),
      startedById: input.userId,
      hourlyRateAmount: room.hourlyRateAmount!,
      graceMinutes: room.graceMinutes,
    };
    if (!(await this.timers.insert(record))) throw RoomTimerAlreadyRunning();
    return toRoomTimerView({
      ...record,
      stoppedAt: null,
      chargedHours: null,
      chargedAmount: null,
      orderItemId: null,
      discarded: false,
    });
  }
}

/**
 * ROOMS-1 — stop the clock and put the time on the bill: one line
 * "<room> · time", quantity = charged hours, unit price = hourly rate. With
 * `discard` the run is closed without charging (started by mistake).
 */
@Injectable()
export class StopRoomTimerUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(ORDERS_TABLE_READER) private readonly tables: OrdersTableReader,
    @Inject(ROOM_TIMER_REPOSITORY) private readonly timers: RoomTimerRepository,
    @Inject(ORDER_SETTINGS_READER) private readonly settings: OrderSettingsReader,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    private readonly createOrder: CreateOrderUseCase,
    private readonly events: DomainEventPublisher,
  ) {}

  async execute(input: RoomTimerInput & { discard?: boolean }): Promise<RoomTimerView> {
    if (!input.restaurantId) throw NoRestaurantInScope();
    const restaurantId = input.restaurantId;
    const timer = await this.timers.findRunningByTable(restaurantId, input.tableId);
    if (!timer || timer.branchId !== input.branchId) throw RoomTimerNotRunning();
    const now = new Date();

    if (input.discard) {
      await this.timers.stop(timer.id, {
        stoppedAt: now,
        stoppedById: input.userId,
        chargedHours: 0,
        chargedAmount: 0,
        orderItemId: null,
        discarded: true,
      });
      return toRoomTimerView({
        ...timer,
        stoppedAt: now,
        chargedHours: 0,
        chargedAmount: 0,
        discarded: true,
      });
    }

    const room = await this.tables.getRoom(restaurantId, timer.tableId);
    const hours = chargedRoomHours(timer.startedAt, now, timer.graceMinutes);
    const amount = roomTimeAmount(hours, timer.hourlyRateAmount);

    // The tab the timer was started on; if it was closed/cancelled meanwhile,
    // the time goes on a new order for the room.
    let order: Order | null = await this.orders.findById(
      restaurantId,
      timer.branchId,
      timer.orderId,
    );
    if (!order || order.isTerminal()) {
      order =
        (await this.orders.findOpenByTable(restaurantId, timer.branchId, timer.tableId)) ??
        (await this.createOrder.execute({
          restaurantId,
          branchId: timer.branchId,
          waiterId: input.userId,
          type: OrderType.DINE_IN,
          tableId: timer.tableId,
        }));
    }

    const name = `${room?.name ?? 'Room'} · time`;
    const item = OrderItem.create({
      id: this.ids.generate(),
      restaurantId,
      branchId: order.branchId,
      orderId: order.id,
      menuItemId: roomTimeMenuItemId(timer.tableId),
      nameSnapshot: name,
      unitPriceAmount: timer.hourlyRateAmount,
      preparationStation: 'OTHER',
      quantity: hours,
      note: null,
      modifiers: [],
      goodName: name,
      unit: 'h',
      adgCode: room?.timeAdgCode ?? null,
      dep: room?.timeDep ?? null,
    });
    const settings = await this.settings.get(restaurantId);
    order.addTimeCharge(item, settings.serviceFeeRateBps);
    await this.orders.save(order);
    await this.events.publishFromAggregate(order);

    await this.timers.stop(timer.id, {
      stoppedAt: now,
      stoppedById: input.userId,
      chargedHours: hours,
      chargedAmount: amount,
      orderItemId: item.id,
      discarded: false,
    });
    return toRoomTimerView({
      ...timer,
      orderId: order.id,
      stoppedAt: now,
      chargedHours: hours,
      chargedAmount: amount,
      orderItemId: item.id,
    });
  }
}

/** ROOMS-1 — running timers of a branch (POS shows elapsed time + amount so far). */
@Injectable()
export class ListRoomTimersUseCase {
  constructor(@Inject(ROOM_TIMER_REPOSITORY) private readonly timers: RoomTimerRepository) {}

  async execute(input: {
    restaurantId: string | null;
    branchId: string;
  }): Promise<RoomTimerView[]> {
    if (!input.restaurantId) throw NoRestaurantInScope();
    const now = new Date();
    const rows = await this.timers.listRunning(input.restaurantId, input.branchId);
    return rows.map((r) => toRoomTimerView(r, now));
  }
}
