// A Forge page left up (HOR-6256's `forgeUp`, set by the store's `showing`, which no input log holds) would put a run's
// sale on Charsi's anvil on the page while its replay, its flag down, sold it (HOR-7816). The anvil takes an item only in
// the Forge's own window (TradeScope.only 'forge', the camp's): anywhere else a Shift-click or the Sell button sells, on
// the page as in its replay. A player's honest Terror clear, refused ("act 2: a command failed: Cannot read properties
// of null (reading 'id')") and first put down to this flag, was the unlogged Buy Back (HOR-7877, buyBackMidRun.test.ts): the
// server's save actions hold her Death Cleaver's sale and its buy back before her pick-up of it.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Command } from '../src/game/commands.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { rollItem, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'sorceress';

type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions;
  logged: <T extends object>(screen: 'gear', actions: T) => T;
};
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

/** A bare Game in a run, in `trade`'s window, the Forge's page flag as `forgeUp` left it. */
function inWindow(save: Save, trade: Record<string, unknown>, forgeUp: boolean) {
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  const say = () => {};
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'town',
    trade,
    forgeUp,
    anvil: null,
    world: { player: { cls: 'barbarian' }, pickups: [] },
    inputLog: { command: (c: Command) => void commands.push(c) },
    hud: { banner: say, note: say, refuse: say, charLine: say, revealCharms: () => true },
    refilter: () => {},
  });
  const actions = game.logged('gear', game.gearActions(CLS, () => {}, true));
  return { game, actions, commands };
}

function sellable(): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: CLS });
    if (item.type !== 'charm' && item.type !== 'jewel') return item;
  }
  throw new Error('nothing rolled');
}

describe("a Forge page left up never takes a run's sale", () => {
  test.skipIf(!TABLES)("Shift-click in a smith's window mid-run sells, the Forge's flag still up from the camp", () => {
    seedRandom(11);
    const save = loadSave(CLS);
    const bag: Item[] = (save.inventoryByClass[CLS] = []);
    const cleaver = sellable();
    expect(stow(bag, [cleaver], INVENTORY)).toBe(true);
    const gold = save.gold;
    const { game, actions, commands } = inWindow(save, { cls: CLS, smith: 'fara', back: () => {} }, true);
    actions.sell(cleaver);
    // Sold, as its replay (whose flag is down) sells it: gone from the bag, paid for, never on the anvil.
    expect(bag.includes(cleaver)).toBe(false);
    expect(save.gold).toBeGreaterThan(gold);
    expect(game.anvil).toBeNull();
    expect(commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['gear.sell']);
  });

  test.skipIf(!TABLES)('the Sell button with an item in hand sells it there too', () => {
    seedRandom(12);
    const save = loadSave(CLS);
    const bag: Item[] = (save.inventoryByClass[CLS] = []);
    const item = sellable();
    expect(stow(bag, [item], INVENTORY)).toBe(true);
    const gold = save.gold;
    const { game, actions } = inWindow(save, { cls: CLS, smith: 'fara', back: () => {} }, true);
    actions.pickUp(item, { grid: 'inventory', ...item.at! });
    expect(save.cursor?.item).toBe(item);
    actions.sellHeld!();
    expect(save.cursor).toBeUndefined();
    expect(bag.includes(item)).toBe(false);
    expect(save.gold).toBeGreaterThan(gold);
    expect(game.anvil).toBeNull();
  });

  test.skipIf(!TABLES)("in the Forge's own window the item still goes on the anvil, unsold", () => {
    seedRandom(13);
    const save = loadSave(CLS);
    const bag: Item[] = (save.inventoryByClass[CLS] = []);
    const item = sellable();
    expect(stow(bag, [item], INVENTORY)).toBe(true);
    const gold = save.gold;
    const { game, actions } = inWindow(save, { cls: CLS, only: 'forge', back: () => {} }, true);
    actions.sell(item);
    expect(bag.includes(item)).toBe(true);
    expect(save.gold).toBe(gold);
    expect(game.anvil).toBe(item.id);
  });
});
