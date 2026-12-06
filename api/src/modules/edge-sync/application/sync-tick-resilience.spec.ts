import { Logger } from '@nestjs/common';
import { SyncPushService } from './sync-push.service';

/**
 * MONITOR-1 regression: the edge sync loops run as `void this.tick()` from a
 * timer. When the hub's Postgres is down, the DB calls inside pushNow()'s own
 * error path throw too — that rejection used to escape tick() unhandled and, on
 * Node 20+, crash the hub API. tick() must now swallow + log it.
 */
describe('edge sync tick resilience', () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  it('SyncPushService.tick never rejects when the database is down', async () => {
    const dbDown = () => Promise.reject(new Error('ECONNREFUSED 127.0.0.1:5432'));
    const prisma = {
      outboxEntry: { findMany: dbDown, count: dbDown, updateMany: dbDown },
      edgeSyncState: { updateMany: dbDown },
    };
    const edge = { isPaired: true, getIdentity: () => ({ nodeId: 'node-1' }) };
    const gate = { isPaused: false };
    const client = { isConfigured: () => true, pushOperational: jest.fn() };
    const config = { get: () => 15_000 };

    const svc = new SyncPushService(
      edge as never,
      client as never,
      prisma as never,
      gate as never,
      config as never,
    );

    // The direct call still surfaces the failure to callers that await it…
    await expect(svc.pushNow()).rejects.toThrow('ECONNREFUSED');
    // …but the timer-driven tick swallows + logs it, and unlocks the next run.
    await expect((svc as unknown as { tick(): Promise<void> }).tick()).resolves.toBeUndefined();
    expect((svc as unknown as { running: boolean }).running).toBe(false);
    expect(Logger.prototype.error).toHaveBeenCalled();
  });
});
