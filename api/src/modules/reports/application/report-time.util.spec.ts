import { bucketKey } from './report-time.util';

describe('bucketKey', () => {
  const tz = 'Asia/Yerevan'; // UTC+4, no DST

  it('labels hours in the restaurant time zone (HOME-2)', () => {
    // 15:30 UTC is 19:30 in Yerevan.
    expect(bucketKey(new Date('2026-12-06T15:30:00Z'), tz, 'hour')).toBe('2026-12-06T19');
  });

  it('rolls the hour bucket over local midnight, not UTC midnight', () => {
    // 21:10 UTC on the 6th is 01:10 on the 7th in Yerevan.
    expect(bucketKey(new Date('2026-12-06T21:10:00Z'), tz, 'hour')).toBe('2026-12-07T01');
    // Local midnight is hour 00, never 24.
    expect(bucketKey(new Date('2026-12-06T20:00:00Z'), tz, 'hour')).toBe('2026-12-07T00');
  });

  it('keeps day, week and month labels unchanged', () => {
    const d = new Date('2026-12-06T15:30:00Z'); // Sunday in Yerevan
    expect(bucketKey(d, tz, 'day')).toBe('2026-12-06');
    expect(bucketKey(d, tz, 'week')).toBe('2026-11-30');
    expect(bucketKey(d, tz, 'month')).toBe('2026-12');
  });
});
