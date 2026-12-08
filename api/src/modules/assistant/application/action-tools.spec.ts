import { readFileSync } from 'fs';
import { join } from 'path';
import { setOpenApiDocument } from '../../../shared/presentation/openapi-document';
import { ACTION_TOOLS, actionCatalog } from './action-tools';
import { ASSISTANT_TOOLS, toMinor, ToolEnv } from './assistant-tools';

const doc = JSON.parse(readFileSync(join(__dirname, '../../../../openapi.json'), 'utf8'));
setOpenApiDocument(doc);

const tool = (name: string) => ASSISTANT_TOOLS.find((t) => t.name === name)!;

function env(send = jest.fn().mockResolvedValue({ data: { id: 'x' } })) {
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
    await expect(preview('UsersController_setPassword')).rejects.toThrow(/Unknown action/);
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
