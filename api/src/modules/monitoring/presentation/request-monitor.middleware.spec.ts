import { EventEmitter } from 'node:events';
import { MonitorEventInput } from '../application/monitor-event';
import { MonitorRecorder } from '../application/monitor-recorder';
import { REDACTED } from '../application/redact';
import { requestMonitorMiddleware } from './request-monitor.middleware';

type AnyReq = Record<string, any>;

function run(
  reqInit: AnyReq,
  status: number,
  opts: Partial<Parameters<typeof requestMonitorMiddleware>[0]> = {},
  locals: AnyReq = {},
) {
  const rec = new MonitorRecorder();
  const recorded: MonitorEventInput[] = [];
  jest.spyOn(rec, 'record').mockImplementation((e) => void recorded.push(e));
  const mw = requestMonitorMiddleware({
    source: 'api',
    slowMs: 1500,
    logReads: false,
    captureBody: 'errors',
    recorder: rec,
    ...opts,
  });
  const req: AnyReq = {
    headers: {},
    method: 'GET',
    originalUrl: '/',
    params: {},
    query: {},
    ...reqInit,
  };
  const headers: Record<string, string> = {};
  const res = Object.assign(new EventEmitter(), {
    statusCode: status,
    locals,
    setHeader: (k: string, v: string) => (headers[k] = v),
  });
  const next = jest.fn();
  mw(req as never, res as never, next);
  // guards run after the middleware and attach the principal
  Object.assign(req, reqInit.afterGuards ?? {});
  res.emit('finish');
  return { recorded, headers, req, next };
}

describe('MONITOR-1 request middleware', () => {
  it('assigns a server-generated request id (header + req), ignoring any client one', () => {
    const a = run({}, 200);
    expect(a.next).toHaveBeenCalled();
    expect(a.headers['X-Request-Id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.req.requestId).toBe(a.headers['X-Request-Id']);
    const b = run({ headers: { 'x-request-id': 'real-request-id-of-someone-else' } }, 200);
    expect(b.headers['X-Request-Id']).not.toBe('real-request-id-of-someone-else');
  });

  it('never stores bodies of credential routes, even when they fail', () => {
    const pem = { clientKeyPem: '-----BEGIN EC PRIVATE KEY-----x', clientCertPem: 'c' };
    for (const url of [
      '/platform/fiscal-config/r1/b1/cert',
      '/consumer/auth/otp/verify',
      '/edge/pair',
      '/auth/pin-login',
      '/consumer/me/phone/confirm',
      '/edge-nodes/pairing-code',
      '/payments/settings/b1',
    ]) {
      const { recorded } = run(
        { method: 'POST', originalUrl: url, body: { ...pem, code: '123456' } },
        400,
      );
      expect(recorded[0].context).toMatchObject({ body: '[not stored: sensitive route]' });
    }
  });

  it('still stores bodies of ordinary failed writes (redacted later)', () => {
    const { recorded } = run(
      { method: 'POST', originalUrl: '/orders/o1/items', body: { qty: 2 } },
      409,
    );
    expect(recorded[0].context).toMatchObject({ body: { qty: 2 } });
  });

  it('caps scanner noise: unmatched 404s and 401s share one fingerprint per IP, no query in message', () => {
    const a = run(
      { originalUrl: '/wp-login.php?x=1', ip: '1.2.3.4' },
      404,
      {},
      {
        monitorError: { code: 'NOT_FOUND', message: 'Cannot GET /wp-login.php?x=1' },
      },
    ).recorded[0];
    const b = run({ originalUrl: '/.env', ip: '1.2.3.4' }, 404).recorded[0];
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.message).toBe('No route for GET /wp-login.php');
    const rec = new MonitorRecorder();
    rec.configure({ perFingerprintPerMinute: 5 });
    for (let i = 0; i < 50; i++) rec.record({ ...b, level: 'INFO' });
    expect(rec.pending).toBe(5);
  });

  it('records a staff write action with route, tenant and actor (no body on success)', () => {
    const { recorded } = run(
      {
        method: 'POST',
        originalUrl: '/orders/o1/items?x=1',
        baseUrl: '',
        route: { path: '/orders/:id/items' },
        params: { id: 'o1' },
        body: { menuItemId: 'm1', quantity: 2 },
        afterGuards: {
          user: { sub: 'u1', organizationId: 'org1', restaurantId: 'r1', branchId: null },
          tenant: { organizationId: 'org1', restaurantId: 'r1', branchId: 'b1' },
        },
      },
      201,
    );
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      kind: 'REQUEST',
      level: 'INFO',
      action: 'POST /orders/:id/items',
      path: '/orders/o1/items',
      statusCode: 201,
      actorType: 'STAFF',
      actorId: 'u1',
      organizationId: 'org1',
      restaurantId: 'r1',
      branchId: 'b1',
    });
    expect(recorded[0].context).toEqual({ params: { id: 'o1' } });
  });

  it('records a failed write with the error, stack and the body (redaction happens in the recorder)', () => {
    const { recorded } = run(
      { method: 'POST', originalUrl: '/orders', body: { email: 'a@b.am', password: 'x' } },
      500,
      {},
      {
        monitorError: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'db down',
          stack: 'Error: db down\n at x',
        },
      },
    );
    expect(recorded[0]).toMatchObject({
      level: 'ERROR',
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: 'db down',
      stack: 'Error: db down\n at x',
      actorType: 'ANONYMOUS',
    });
    expect((recorded[0].context as AnyReq).body).toEqual({ email: 'a@b.am', password: 'x' });
    // and the real recorder redacts it before storing
    const rec = new MonitorRecorder();
    rec.record(recorded[0]);
    expect(((rec as any).buffer[0].context as AnyReq).body.password).toBe(REDACTED);
  });

  it('skips successful reads, health checks and sync traffic; keeps slow reads and failures', () => {
    expect(run({ originalUrl: '/menu' }, 200).recorded).toHaveLength(0);
    expect(run({ method: 'POST', originalUrl: '/health' }, 200).recorded).toHaveLength(0);
    expect(run({ method: 'POST', originalUrl: '/edge-sync/push' }, 200).recorded).toHaveLength(0);
    expect(run({ method: 'POST', originalUrl: '/edge-sync/push' }, 503).recorded).toHaveLength(1);
    expect(run({ originalUrl: '/menu' }, 404).recorded[0].level).toBe('WARN');
    expect(run({ originalUrl: '/menu' }, 401).recorded[0].level).toBe('INFO');
    expect(run({ originalUrl: '/menu' }, 200, { slowMs: 0.000001 }).recorded[0].level).toBe('WARN');
    expect(run({ originalUrl: '/menu' }, 200, { logReads: true }).recorded).toHaveLength(1);
  });

  it('attributes platform admins and consumers', () => {
    expect(
      run(
        {
          method: 'PATCH',
          originalUrl: '/platform/plans/p1',
          afterGuards: { platformUser: { sub: 'pa1' } },
        },
        200,
      ).recorded[0],
    ).toMatchObject({ actorType: 'PLATFORM', actorId: 'pa1' });
    expect(
      run(
        {
          method: 'POST',
          originalUrl: '/app/orders',
          afterGuards: { consumerUser: { sub: 'c1' } },
        },
        201,
      ).recorded[0],
    ).toMatchObject({ actorType: 'CONSUMER', actorId: 'c1' });
  });
});
