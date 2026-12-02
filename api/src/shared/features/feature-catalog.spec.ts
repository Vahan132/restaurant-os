import { parseOverrides, resolveFeatures } from './feature-catalog';

describe('resolveFeatures (FEATURES-1)', () => {
  it('follows the plan when there is no override', () => {
    const on = resolveFeatures(['POS', 'KDS', 'ROOMS'], {});
    expect(on).toContain('KDS');
    expect(on).toContain('ROOMS');
    expect(on).not.toContain('INVENTORY');
  });
  it('an override wins over the plan, both ways', () => {
    const on = resolveFeatures(['KDS'], { KDS: false, INVENTORY: true });
    expect(on).not.toContain('KDS');
    expect(on).toContain('INVENTORY');
  });
  it('no plan → everything on (except forced off)', () => {
    const on = resolveFeatures(null, { AUDIT_LOG: false });
    expect(on).toContain('RESERVATIONS');
    expect(on).not.toContain('AUDIT_LOG');
  });
  it('ignores unknown codes and non-boolean values in stored overrides', () => {
    expect(parseOverrides({ KDS: false, NOPE: true, ROOMS: 'yes' })).toEqual({ KDS: false });
  });
});
