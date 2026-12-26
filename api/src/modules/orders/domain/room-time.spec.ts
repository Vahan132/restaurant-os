import { chargedRoomHours, roomTimeAmount } from './room-time';

const t0 = new Date('2026-12-01T18:00:00Z');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe('chargedRoomHours (ROOMS-1)', () => {
  it('charges at least one hour', () => {
    expect(chargedRoomHours(t0, at(0), 0)).toBe(1);
    expect(chargedRoomHours(t0, at(5), 0)).toBe(1);
    expect(chargedRoomHours(t0, at(60), 0)).toBe(1);
  });
  it('charges every started hour without grace', () => {
    expect(chargedRoomHours(t0, at(61), 0)).toBe(2);
    expect(chargedRoomHours(t0, at(179), 0)).toBe(3);
  });
  it('does not charge the grace minutes over a full hour', () => {
    expect(chargedRoomHours(t0, at(70), 10)).toBe(1);
    expect(chargedRoomHours(t0, at(71), 10)).toBe(2);
    expect(chargedRoomHours(t0, at(130), 10)).toBe(2);
  });
  it('multiplies by the hourly rate', () => {
    expect(roomTimeAmount(3, 5000)).toBe(15000);
  });
});
