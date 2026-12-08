import { MonitorRecorder } from './monitor-recorder';
import {
  fingerprint,
  isSecretKey,
  normalizeMessage,
  redact,
  REDACTED,
  redactUrlSecrets,
} from './redact';

describe('MONITOR-1 redact', () => {
  it('hides secrets at any depth and keeps ordinary fields', () => {
    const out = redact({
      email: 'a@b.am',
      password: 'hunter2',
      companyName: 'Art Group',
      footprint: 'x',
      staff: { pin: '1234', name: 'Ani', apiKey: 'k', refreshToken: 't' },
      card: { cardNumber: '4111', cvv: '123' },
      items: [{ code: 'ITM-1', qty: 2 }],
    }) as Record<string, any>;
    expect(out.email).toBe('a@b.am');
    expect(out.password).toBe(REDACTED);
    expect(out.companyName).toBe('Art Group');
    expect(out.footprint).toBe('x');
    expect(out.staff).toEqual({
      pin: REDACTED,
      name: 'Ani',
      apiKey: REDACTED,
      refreshToken: REDACTED,
    });
    expect(out.card).toEqual({ cardNumber: REDACTED, cvv: REDACTED });
    // a menu item "code" is NOT a secret
    expect(out.items).toEqual([{ code: 'ITM-1', qty: 2 }]);
  });

  it('classifies keys', () => {
    for (const k of [
      'password',
      'newPassword',
      'webhook_secret',
      'accessToken',
      'x-api-key',
      'otp',
      'staffPin',
      'key',
    ])
      expect(isSecretKey(k)).toBe(true);
    for (const k of [
      'company',
      'shipping',
      'mapping',
      'name',
      'code',
      'keyboard',
      'spinner',
      'expand',
    ])
      expect(isSecretKey(k)).toBe(false);
  });

  it('cuts long strings and arrays, survives cycles and buffers', () => {
    const a: Record<string, unknown> = {
      s: 'x'.repeat(900),
      list: Array.from({ length: 50 }, (_, i) => i),
    };
    a.self = a;
    a.file = Buffer.alloc(10);
    const out = redact(a) as Record<string, any>;
    expect((out.s as string).length).toBeLessThan(520);
    expect(out.list).toHaveLength(31);
    expect(out.self).toBe('[cycle]');
    expect(out.file).toBe('[binary 10 bytes]');
  });

  it('groups the same failure with different ids into one fingerprint', () => {
    expect(normalizeMessage('Order clx1abcdefghijklmnopqrstu not found (42)')).toBe(
      normalizeMessage('Order clx9zyxwvutsrqponmlkjihgf not found (7)'),
    );
    const a = fingerprint({
      source: 'api',
      kind: 'REQUEST',
      message: 'Item "Pizza" missing',
      route: '/orders/:id',
    });
    const b = fingerprint({
      source: 'api',
      kind: 'REQUEST',
      message: 'Item "Soup" missing',
      route: '/orders/:id',
    });
    const c = fingerprint({
      source: 'pos',
      kind: 'REQUEST',
      message: 'Item "Soup" missing',
      route: '/orders/:id',
    });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('MONITOR-1 redactUrlSecrets', () => {
  it('hides secret query params in URLs and breadcrumb text, keeps the rest', () => {
    expect(redactUrlSecrets('https://artrestos.am/hy/reset-password?token=abc123&lang=hy')).toBe(
      `https://artrestos.am/hy/reset-password?token=${REDACTED}&lang=hy`,
    );
    expect(redactUrlSecrets('navigate /verify-email?email=a%40b.am&code_verifier=x')).toBe(
      `navigate /verify-email?email=a%40b.am&code_verifier=${REDACTED}`,
    );
    expect(redactUrlSecrets('GET /orders?page=2 → 500')).toBe('GET /orders?page=2 → 500');
    expect(redactUrlSecrets(null)).toBeNull();
  });
});

describe('MONITOR-1 MonitorRecorder', () => {
  let rec: MonitorRecorder;
  beforeEach(() => {
    rec = new MonitorRecorder();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('buffers, redacts context, fingerprints problems and writes in batches', async () => {
    const written: unknown[][] = [];
    rec.configure({ batchSize: 2 });
    rec.setWriter(async (batch) => {
      written.push(batch);
    });
    rec.record({
      kind: 'REQUEST',
      level: 'INFO',
      source: 'api',
      action: 'POST /orders',
      context: { body: { pin: '1' } },
    });
    rec.record({ kind: 'REQUEST', level: 'ERROR', source: 'api', message: 'boom' });
    rec.record({ kind: 'LOG', level: 'WARN', source: 'api', message: 'careful' });
    await rec.flush();
    expect(written.map((b) => b.length)).toEqual([2, 1]);
    const [info, err] = written[0] as Array<Record<string, any>>;
    expect(info.context).toEqual({ body: { pin: REDACTED } });
    expect(info.fingerprint).toBeNull();
    expect(err.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(rec.pending).toBe(0);
  });

  it('keeps the batch when the database write fails, and retries', async () => {
    let fail = true;
    const written: unknown[] = [];
    rec.setWriter(async (batch) => {
      if (fail) throw new Error("Can't reach database server at `postgres:5432`");
      written.push(...batch);
    });
    rec.record({ kind: 'CRASH', level: 'FATAL', source: 'api', message: 'x' });
    await rec.flush();
    expect(rec.pending).toBe(1);
    fail = false;
    await rec.flush();
    expect(written).toHaveLength(1);
    expect(rec.stats.writeFailures).toBe(1);
  });

  it('strips NUL bytes (Postgres refuses them) from text and context', async () => {
    const written: Array<Record<string, any>> = [];
    rec.setWriter(async (b) => void written.push(...(b as Array<Record<string, any>>)));
    rec.record({
      kind: 'CLIENT',
      level: 'ERROR',
      source: 'pos',
      message: 'a\u0000b',
      context: { 'k\u0000': 'v\u0000' },
    });
    await rec.flush();
    expect(written[0].message).toBe('ab');
    expect(written[0].context).toEqual({ k: 'v' });
  });

  it('a row the database refuses is dropped alone — it never blocks the log', async () => {
    const written: unknown[] = [];
    rec.setWriter(async (batch) => {
      if (batch.some((e) => e.message === 'poison')) {
        throw Object.assign(new Error('invalid input syntax'), { code: 'P2010' });
      }
      written.push(...batch);
    });
    rec.record({ kind: 'LOG', level: 'ERROR', source: 'api', message: 'ok 1' });
    rec.record({ kind: 'LOG', level: 'ERROR', source: 'api', message: 'poison' });
    rec.record({ kind: 'LOG', level: 'ERROR', source: 'api', message: 'ok 2' });
    await rec.flush();
    expect(written).toHaveLength(2);
    expect(rec.pending).toBe(0);
    expect(rec.stats.dropped).toBe(1);
  });

  it('rate-limits an error storm per fingerprint and reports the suppressed count', () => {
    rec.configure({ perFingerprintPerMinute: 3 });
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++)
      rec.record({ kind: 'LOG', level: 'ERROR', source: 'api', message: 'same' }, t0 + i);
    expect(rec.pending).toBe(3);
    expect(rec.stats.suppressed).toBe(7);
    // next minute: allowed again, carrying the count
    rec.record({ kind: 'LOG', level: 'ERROR', source: 'api', message: 'same' }, t0 + 61_000);
    const buffered = (rec as unknown as { buffer: Array<Record<string, any>> }).buffer;
    expect(buffered[3].context).toEqual({ suppressedRepeats: 7 });
    // user actions (INFO) are never rate-limited
    for (let i = 0; i < 10; i++)
      rec.record({ kind: 'REQUEST', level: 'INFO', source: 'api', action: 'POST /x' }, t0);
    expect(rec.pending).toBe(14);
  });

  it('is bounded: drops INFO first when over capacity', () => {
    rec.configure({ maxBuffer: 3 });
    rec.record({ kind: 'REQUEST', level: 'ERROR', source: 'api', message: 'e1' });
    for (let i = 0; i < 5; i++) rec.record({ kind: 'REQUEST', level: 'INFO', source: 'api' });
    const buffered = (rec as unknown as { buffer: Array<Record<string, any>> }).buffer;
    expect(buffered).toHaveLength(3);
    expect(buffered[0].level).toBe('ERROR');
    expect(rec.stats.dropped).toBe(3);
  });

  it('never throws and does nothing when disabled', () => {
    rec.configure({ enabled: false });
    rec.record({ kind: 'REQUEST', level: 'ERROR', source: 'api' });
    expect(rec.pending).toBe(0);
    rec.configure({ enabled: true });
    const bad = { kind: 'LOG', level: 'ERROR', source: 'api', context: {} } as never as Record<
      string,
      unknown
    >;
    Object.defineProperty(bad, 'message', {
      get: () => {
        throw new Error('evil');
      },
    });
    expect(() => rec.record(bad as never)).not.toThrow();
  });
});
