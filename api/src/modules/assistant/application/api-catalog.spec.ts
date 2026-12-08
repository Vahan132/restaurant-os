import { readFileSync } from 'fs';
import { join } from 'path';
import { buildCatalog, describeAction, fillPath, pickQuery, searchActions } from './api-catalog';

// The committed spec mirrors the controllers; the runtime catalog is built from
// the live document in exactly the same way.
const doc = JSON.parse(readFileSync(join(__dirname, '../../../../openapi.json'), 'utf8'));
const catalog = buildCatalog(doc);
const byKey = (method: string, path: string) =>
  catalog.find((a) => a.method === method && a.path === path);

describe('buildCatalog', () => {
  it('offers the restaurant admin areas', () => {
    expect(catalog.length).toBeGreaterThan(150);
    for (const [m, p] of [
      ['POST', '/menu/items'],
      ['PATCH', '/menu/items/{id}/price'],
      ['POST', '/inventory/suppliers'],
      ['POST', '/tables'],
      ['PATCH', '/roles/{id}'],
      ['GET', '/reports/sales/summary'],
    ]) {
      expect(byKey(m, p)).toBeDefined();
    }
  });

  it('leaves out platform, sign-in, guest, hub-sync and upload endpoints', () => {
    for (const a of catalog) {
      expect(a.path).not.toMatch(
        /^\/(platform|platform-admin|public|consumer|auth|edge|edge-sync|media|assistant)(\/|$)/,
      );
    }
  });

  it('lists secrets, billing, payments, HDM, hubs and devices as sensitive', () => {
    const sensitive = (m: string, p: string) => byKey(m, p)?.sensitive;
    expect(sensitive('PATCH', '/users/{id}/password')).toBe(true);
    expect(sensitive('POST', '/users')).toBe(true); // carries the new user's password
    expect(sensitive('GET', '/staff-pins/{userId}/pin')).toBe(true);
    expect(sensitive('POST', '/staff-pins/{userId}/reset')).toBe(true); // returns the PIN once
    expect(sensitive('PUT', '/fiscal/settings/hdm')).toBe(true);
    expect(sensitive('POST', '/fiscal/device/report/z')).toBe(true);
    expect(sensitive('PUT', '/payments/settings')).toBe(true);
    expect(sensitive('POST', '/account/subscription/change-plan')).toBe(true);
    expect(sensitive('POST', '/devices')).toBe(true);
    expect(sensitive('POST', '/edge-nodes/pairing-code')).toBe(true);
  });

  it('keeps everyday actions and plain reads unlocked', () => {
    expect(byKey('POST', '/staff-pins/{userId}/unlock')?.sensitive).toBe(false);
    expect(byKey('POST', '/menu/items')?.sensitive).toBe(false);
    expect(byKey('GET', '/fiscal/settings')?.sensitive).toBe(false);
    expect(byKey('GET', '/account')?.sensitive).toBe(false);
  });

  it('skips file uploads', () => {
    expect(byKey('POST', '/sales-import')).toBeUndefined();
  });
});

describe('searchActions', () => {
  it('finds the obvious action first', () => {
    expect(searchActions(catalog, 'create menu item')[0].path).toBe('/menu/items');
    expect(searchActions(catalog, 'add supplier', 'change')[0].path).toBe('/inventory/suppliers');
    expect(searchActions(catalog, 'set dish price')[0].path).toBe('/menu/items/{id}/price');
    expect(searchActions(catalog, 'cancel order', 'change')[0].path).toBe('/orders/{id}/cancel');
  });

  it('filters by kind and returns nothing for an empty query', () => {
    expect(searchActions(catalog, 'menu items', 'read').every((a) => a.kind === 'read')).toBe(true);
    expect(searchActions(catalog, 'the of')).toEqual([]);
  });
});

describe('describeAction', () => {
  it('resolves the body schema', () => {
    const d = describeAction(doc, byKey('POST', '/menu/items')!) as {
      body: { properties: Record<string, unknown>; required: string[] };
    };
    expect(d.body.properties).toHaveProperty('name');
    expect(d.body.properties).toHaveProperty('categoryId');
    expect(d.body.required).toEqual(expect.arrayContaining(['name', 'categoryId']));
  });
});

describe('fillPath / pickQuery', () => {
  const price = byKey('PATCH', '/menu/items/{id}/price')!;

  it('fills and encodes path parameters', () => {
    expect(fillPath(price, { id: 'abc 1' })).toBe('/menu/items/abc%201/price');
  });

  it('refuses missing or path-changing values', () => {
    expect(() => fillPath(price, {})).toThrow(/Missing/);
    expect(() => fillPath(price, { id: '../users' })).toThrow(/Bad value/);
    expect(() => fillPath(price, { id: 'a/b' })).toThrow(/Bad value/);
  });

  it('keeps only declared query parameters', () => {
    const list = byKey('GET', '/menu/items')!;
    const q = pickQuery(list, { page: 2, evil: 'x', limit: '10' });
    expect(q).toHaveProperty('page', 2);
    expect(q).not.toHaveProperty('evil');
  });
});
