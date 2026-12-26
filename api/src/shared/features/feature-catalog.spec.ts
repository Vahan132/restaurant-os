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
  it('opt-in features stay off without a plan, unless overridden (AI-2)', () => {
    expect(resolveFeatures(null, {})).not.toContain('AI_ASSISTANT');
    expect(resolveFeatures(null, { AI_ASSISTANT: true })).toContain('AI_ASSISTANT');
    expect(resolveFeatures(['AI_ASSISTANT'], {})).toContain('AI_ASSISTANT');
  });
  it('ignores unknown codes and non-boolean values in stored overrides', () => {
    expect(parseOverrides({ KDS: false, NOPE: true, ROOMS: 'yes' })).toEqual({ KDS: false });
  });
});

describe('business type defaults (BIZTYPE-1)', () => {
  it('a restaurant starts without rooms; entertainment and mixed keep them', () => {
    expect(resolveFeatures(['ROOMS', 'KDS'], {}, 'RESTAURANT')).not.toContain('ROOMS');
    expect(resolveFeatures(['ROOMS', 'KDS'], {}, 'BAR')).not.toContain('ROOMS');
    expect(resolveFeatures(['ROOMS', 'KDS'], {}, 'ENTERTAINMENT')).toContain('ROOMS');
    expect(resolveFeatures(['ROOMS', 'KDS'], {}, 'MIXED')).toContain('ROOMS');
  });
  it('the plan still limits and an override still wins', () => {
    expect(resolveFeatures(['KDS'], {}, 'ENTERTAINMENT')).not.toContain('ROOMS');
    expect(resolveFeatures(['KDS'], { ROOMS: true }, 'RESTAURANT')).toContain('ROOMS');
  });
});

describe('per-app functions (APPFN-1)', () => {
  it('are on whatever the plan lists, until a super admin switches them off', () => {
    expect(resolveFeatures(['KDS'], {})).toContain('POS_SERVED');
    expect(resolveFeatures(null, {})).toContain('POS_SERVED');
    expect(resolveFeatures(['KDS'], { POS_SERVED: false })).not.toContain('POS_SERVED');
  });
});
