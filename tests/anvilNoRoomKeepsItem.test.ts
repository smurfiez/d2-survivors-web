// HOR-8939: an item put on Charsi's anvil goes back where it was lifted from (Game.ts toAnvil), and the anvil names it
// there. With every grid full and its own cells taken (a crafted item that came up into the hand in a swap, the
// inventory and stash full), the put back found no room and left it in its grid with no cell (meta.ts putBackTo,
// `aside: null`), drawn nowhere till a cell frees, while the anvil named it: a player's Tools of the Trade boots
// "vanished" in the Forge with a full inventory. It stays in the hand now, refused, and the anvil names nothing.
import { beforeAll, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { INVENTORY, settle, SHARED_TABS, STASH } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import type { ActionResult } from '../src/game/saveActions.ts';

const CLS: ClassName = 'sorceress';
let ids = 0;
const item = (base: string, type: string, rarity = 'magic') => ({ id: `item${++ids}`, base, type, rarity, name: `Fine ${base}`, level: 30, mods: [] }) as unknown as Item;
const filled = (count: number, size: typeof INVENTORY) => {
  const items = Array.from({ length: count }, () => item('Ring', 'ring'));
  settle(items, size);
  return items;
};

type Bare = Record<string, unknown> & { toAnvil(refresh: () => void): void };
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

/** A bare Game at Charsi's Forge in the camp, offline, with `save`: what it refused, and what the anvil names. */
function atForge(save: Save, act?: () => ActionResult) {
  const refused: string[] = [];
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save,
    camp: {},
    anvil: null,
    anvilFocus: false,
    replaySeeds: null,
    hud: { refuse: (text: string) => refused.push(text), banner: () => {}, charLine: () => {} },
    refilter: () => {},
    afterGear: () => {},
    ...(act && { act }),
  });
  return { game, refused };
}

/** Her inventory and every stash tab full of rings, and crafted boots in her hand whose cells a ring has taken. */
function full(stashRoom = false): { save: Save; boots: Item } {
  const save = loadSave(CLS) as Save;
  const boots = item('Boots', 'boots', 'crafted');
  save.inventoryByClass[CLS] = filled(INVENTORY.columns * INVENTORY.rows, INVENTORY);
  save.stashTabs[CLS] = filled(stashRoom ? 0 : STASH.columns * STASH.rows, STASH);
  for (const tab of SHARED_TABS) save.stashTabs[tab] = filled(stashRoom ? 0 : STASH.columns * STASH.rows, STASH);
  save.cursor = { item: boots, cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
  return { save, boots };
}

describe("an item put on Charsi's anvil with no room for it (HOR-8939)", () => {
  test('stays in the hand, refused, and the anvil names nothing: never left unseen in a full grid', () => {
    const { save, boots } = full();
    const { game, refused } = atForge(save);
    game.toAnvil(() => {});
    expect(save.cursor?.item).toBe(boots);
    expect(save.inventoryByClass[CLS]).not.toContain(boots);
    expect(game.anvil).toBeNull();
    expect(refused).toEqual(['No room for it']);
  });

  test('with room in the stash it goes there as before, and the anvil names it', () => {
    const { save, boots } = full(true);
    const { game, refused } = atForge(save);
    game.toAnvil(() => {});
    expect(save.cursor).toBeUndefined();
    expect(save.stashTabs[CLS]).toContain(boots);
    expect(boots.at).toBeDefined();
    expect(game.anvil).toBe(boots.id);
    expect(refused).toEqual([]);
  });

  test('a put back that waits (online, a roll still out) leaves the anvil naming nothing: the item is still in the hand', () => {
    const { save, boots } = full(true);
    const { game } = atForge(save, () => ({ ok: false, save, error: 'pending' }));
    game.toAnvil(() => {});
    expect(save.cursor?.item).toBe(boots);
    expect(game.anvil).toBeNull();
  });
});
