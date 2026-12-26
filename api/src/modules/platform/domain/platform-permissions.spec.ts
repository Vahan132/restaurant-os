import {
  ALL_PLATFORM_PERMISSIONS,
  grants,
  normalizePermissions,
  unknownPermissions,
} from './platform-permissions';

describe('platform permissions', () => {
  it('manage implies view', () => {
    expect(grants(['content.manage'], 'content.view')).toBe(true);
    expect(grants(['content.view'], 'content.manage')).toBe(false);
    expect(grants(['plans.manage'], 'content.view')).toBe(false);
  });
  it('normalizes: drops unknown, adds implied view, keeps catalog order', () => {
    expect(normalizePermissions(['content.manage', 'bogus', 'plans.view', 'plans.view'])).toEqual([
      'plans.view',
      'content.view',
      'content.manage',
    ]);
    expect(unknownPermissions(['users.manage', 'dashboard.view'])).toEqual(['users.manage']);
  });
  it('view-only sections have no manage permission', () => {
    expect(ALL_PLATFORM_PERMISSIONS).toContain('users.view');
    expect(ALL_PLATFORM_PERMISSIONS).not.toContain('users.manage');
    expect(ALL_PLATFORM_PERMISSIONS).not.toContain('team.view');
  });
});
