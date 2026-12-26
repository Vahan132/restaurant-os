import { readFileSync } from 'fs';
import { join } from 'path';
import { setOpenApiDocument } from '../../../shared/presentation/openapi-document';
import { ACTION_TOOLS, actionCatalog } from './action-tools';
import { ASSISTANT_TOOLS, toMinor, ToolEnv } from './assistant-tools';

const doc = JSON.parse(readFileSync(join(__dirname, '../../../../openapi.json'), 'utf8'));
setOpenApiDocument(doc);

const tool = (name: string) => ASSISTANT_TOOLS.find((t) => t.name === name)!;

function env(send = jest.fn().mockResolvedValue({ data: { id: 'x' } }), sensitiveAllowed = false) {
  const api = {
    send,
    get: jest.fn().mockResolvedValue([{ id: 'c1', name: 'Drinks', status: 'ACTIVE' }]),
    post: jest
      .fn()
      .mockImplementation((path: string) =>
        Promise.resolve({ id: path === '/menu/categories' ? 'cnew' : `i${Math.random()}` }),
      ),
    patch: jest.fn().mockResolvedValue({}),
  };
  return {
    api,
    env: {
      api: api as unknown as ToolEnv['api'],
      currency: 'AMD',
      timeZone: 'Asia/Yerevan',
      today: '2026-12-07',
      branchId: 'b1',
      sensitiveAllowed,
    } as ToolEnv,
  };
}

const id = (method: string, path: string) =>
  actionCatalog().find((a) => a.method === method && a.path === path)!.id;

describe('action tools', () => {
  it('are registered with the assistant', () => {
    for (const t of ACTION_TOOLS) expect(tool(t.name)).toBe(t);
    expect(tool('run_change_action').kind).toBe('write');
    expect(tool('run_read_action').kind).toBe('read');
  });

  it('run_read_action refuses change actions', async () => {
    const { env: e } = env();
    await expect(
      tool('run_read_action').run({ actionId: id('POST', '/tables') }, e),
    ).rejects.toThrow(/run_change_action/);
  });

  it('run_change_action previews every call, then runs them', async () => {
    const send = jest.fn().mockResolvedValue({ data: { ok: true } });
    const { env: e } = env(send);
    const args = {
      calls: [
        {
          actionId: id('PATCH', '/menu/items/{id}/price'),
          pathParams: { id: 'm1' },
          body: { priceAmount: 35000 },
        },
        { actionId: id('DELETE', '/menu/items/{id}'), pathParams: { id: 'm2' } },
      ],
    };
    const p = await tool('run_change_action').preview!(args, e);
    expect(p.title).toBe('2 changes');
    expect(p.details.join('\n')).toMatch(/priceAmount: 35000/);
    expect(p.details.join('\n')).toMatch(/cannot be undone/);

    const out = (await tool('run_change_action').run(args, e)) as { ok: boolean };
    expect(out.ok).toBe(true);
    expect(send).toHaveBeenNthCalledWith(
      1,
      'PATCH',
      '/menu/items/m1/price',
      {},
      { priceAmount: 35000 },
    );
    expect(send).toHaveBeenNthCalledWith(2, 'DELETE', '/menu/items/m2', {}, undefined);
  });

  it('run_change_action refuses unknown, read-only and excluded actions', async () => {
    const { env: e } = env();
    const preview = (actionId: string) =>
      tool('run_change_action').preview!({ calls: [{ actionId }] }, e);
    await expect(preview('Nope_x')).rejects.toThrow(/Unknown action/);
    await expect(preview(id('GET', '/menu/items'))).rejects.toThrow(/run_read_action/);
    await expect(preview('Nope_y')).rejects.toThrow(/Unknown action/);
  });

  it('locks sensitive actions until the owner allows them', async () => {
    const args = {
      calls: [
        {
          actionId: id('PATCH', '/users/{id}/password'),
          pathParams: { id: 'u2' },
          body: { password: 'x' },
        },
      ],
    };
    await expect(tool('run_change_action').preview!(args, env().env)).rejects.toThrow(
      /sensitive action/,
    );
    const read = { actionId: id('GET', '/staff-pins/{userId}/pin'), pathParams: { userId: 'u2' } };
    await expect(tool('run_read_action').run(read, env().env)).rejects.toThrow(/sensitive action/);

    const allowed = env(jest.fn().mockResolvedValue({ data: {} }), true).env;
    const p = await tool('run_change_action').preview!(args, allowed);
    expect(p.sensitive).toBe(true);
    expect(p.details.join('\n')).toMatch(/Sensitive action/);
  });

  it('find_actions shows sensitive actions as locked', async () => {
    const out = (await tool('find_actions').run({ query: 'change user password' }, env().env)) as {
      actions: { path: string; locked?: boolean }[];
    };
    expect(out.actions.find((a) => a.path === '/users/{id}/password')?.locked).toBe(true);
  });
});

describe('add_menu_items', () => {
  it('converts typed prices to minor units', () => {
    expect(toMinor(350, 'AMD')).toBe(35000);
    expect(toMinor('1 250,5', 'AMD')).toBe(125050);
    expect(toMinor('350 AMD', 'AMD')).toBe(35000);
    expect(toMinor(-1, 'AMD')).toBeNull();
    expect(toMinor('abc', 'AMD')).toBeNull();
  });

  it('previews the list and creates items with prices', async () => {
    const { api, env: e } = env();
    const args = {
      newCategoryName: 'Drinks',
      station: 'BAR',
      items: [
        { name: 'Cola, Fanta, Sprite 0,5', price: 500 },
        { name: 'Թան 0,33', price: 350 },
      ],
    };
    const p = await tool('add_menu_items').preview!(args, e);
    expect(p.title).toBe('Add 2 items in a new category "Drinks"');
    expect(p.details[0]).toMatch(/Cola, Fanta, Sprite 0,5 — /);

    const out = (await tool('add_menu_items').run(args, e)) as { added: number; ok: boolean };
    expect(out).toMatchObject({ ok: true, added: 2, categoryId: 'cnew' });
    expect(api.post).toHaveBeenCalledWith('/menu/items', {
      name: 'Թան 0,33',
      categoryId: 'cnew',
      preparationStation: 'BAR',
    });
    expect(api.patch).toHaveBeenCalledWith(expect.stringMatching(/\/price$/), {
      priceAmount: 35000,
    });
  });

  it('reports items it could not price instead of failing silently', async () => {
    const { api, env: e } = env();
    api.patch.mockRejectedValue(new Error('Missing permission menu:item:set_price'));
    const out = (await tool('add_menu_items').run(
      { categoryId: 'c1', items: [{ name: 'Pulpy', price: 550 }] },
      e,
    )) as { ok: boolean; addedWithoutPrice: string[] };
    expect(out.ok).toBe(false);
    expect(out.addedWithoutPrice[0]).toMatch(/Pulpy.*set_price/);
  });
});

describe('translate_menu (AI-4)', () => {
  function menuEnv() {
    const translate = jest.fn(
      async (_s: string, targets: string[], items: { id: string; text: string }[]) => ({
        translations: Object.fromEntries(
          items.map((i) => [i.id, Object.fromEntries(targets.map((t) => [t, `${i.text} (${t})`]))]),
        ),
        errors: [],
      }),
    );
    const api = {
      get: jest.fn().mockImplementation((path: string) =>
        Promise.resolve(
          path === '/menu/items'
            ? [
                {
                  id: 'i1',
                  name: 'Թան 0,33',
                  description: null,
                  nameI18n: { hy: null, ru: null, en: null },
                },
                {
                  id: 'i2',
                  name: 'Cola 0,5',
                  description: null,
                  nameI18n: { hy: null, ru: 'Кола 0,5', en: null },
                },
              ]
            : [
                {
                  id: 'c1',
                  name: 'Ըմպելիքներ',
                  description: null,
                  nameI18n: { hy: 'Ըմպելիքներ', ru: null, en: null },
                },
              ],
        ),
      ),
      patch: jest.fn().mockResolvedValue({}),
    };
    return {
      api,
      translate,
      env: {
        api,
        currency: 'AMD',
        timeZone: 'UTC',
        today: '2026-12-08',
        branchId: 'b1',
        sensitiveAllowed: false,
        translate,
      } as unknown as ToolEnv,
    };
  }

  it('asks Gemini per source language and freezes its texts for the Confirm', async () => {
    const { env: e, translate } = menuEnv();
    const p = await tool('translate_menu').preview!({}, e);
    // Armenian names are translated from hy, English ones from en.
    expect(translate.mock.calls.map((c) => c[0]).sort()).toEqual(['en', 'hy']);
    const plan = (p.args as { plan: { id: string; set: Record<string, string> }[] }).plan;
    const tan = plan.find((x) => x.id === 'i1')!;
    expect(tan.set).toEqual({
      nameHy: 'Թան 0,33',
      nameRu: 'Թան 0,33 (ru)',
      nameEn: 'Թան 0,33 (en)',
    });
    // Existing Russian is kept when only missing ones are asked for.
    expect(plan.find((x) => x.id === 'i2')!.set).toEqual({
      nameEn: 'Cola 0,5',
      nameHy: 'Cola 0,5 (hy)',
    });
    expect(p.details.join('\n')).toMatch(/Gemini/);
  });

  it('saves exactly the frozen plan', async () => {
    const { env: e, api } = menuEnv();
    const p = await tool('translate_menu').preview!({ targets: ['ru'] }, e);
    const out = (await tool('translate_menu').run(p.args!, e)) as { ok: boolean; saved: number };
    expect(out.ok).toBe(true);
    expect(api.patch).toHaveBeenCalledWith('/menu/items/i1', { nameRu: 'Թան 0,33 (ru)' });
    expect(api.patch).toHaveBeenCalledWith('/menu/categories/c1', { nameRu: 'Ըմպելիքներ (ru)' });
  });

  it('refuses a plan with fields other than translations', async () => {
    const { env: e, api } = menuEnv();
    await tool('translate_menu').run(
      { plan: [{ type: 'item', id: 'i1', label: 'x', set: { priceAmount: 1, nameRu: 'ok' } }] },
      e,
    );
    expect(api.patch).toHaveBeenCalledWith('/menu/items/i1', { nameRu: 'ok' });
  });
});
