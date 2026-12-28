// HOR-6175: a player moved Larzuk's Essence about the inventory and "lost all their essences":
// every put-down over an item socketed it and spent one, though the stack was only lifted to move. As D2's tome turns
// the cursor into its scroll, the essence is used only from the use cursor (Game.ts liftToUse, Held.use). Since
// HOR-8315 the essences are a count beside the keys, off the grids: nothing picks a stack up to move, a click lifts one
// to use, and put down anywhere but an item it goes back. Run on Game.ts's own gearActions over a bare game.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { makeEssence, rollBase, stackCount, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), speak: () => {}, itemSound: () => {} }));

type Fake = Record<string, any>;
const KEY = 'd2-survivors/save/v1';
// How many sockets a Mage Plate holds is gemsockets', in the extracted tables (as tests/sockets.test.ts reads them).
const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
afterAll(() => useItemStats(null));

let bareGame: (save: Save, cls: ClassName) => Fake;
beforeAll(async () => {
  useItemStats(tables);
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  bareGame = (save, cls) => {
    const game = Object.create(Game.prototype) as Fake;
    const lines: string[] = [];
    const hud = { lines, charLine: (text: string) => lines.push(text), refuse: (text: string) => lines.push(text), banner: (text: string) => lines.push(text) };
    Object.assign(game, { save, camp: true, stashTab: 'shared1', kit: { id: cls }, hud, refilter: () => {} });
    return game;
  };
});

/** An Amazon's save: a stack of 5 essences in the count (HOR-8315), a rare Mage Plate (2×3) in her inventory. */
const inventory = () => {
  localStorage.removeItem(KEY);
  const save = loadSave('amazon');
  const stack: Item = makeEssence(60, 5);
  const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), at: { x: 3, y: 0 } };
  save.inventoryByClass = { amazon: [plate] };
  save.essences = [stack];
  return { save, stack, plate, actions: bareGame(save, 'amazon').gearActions('amazon', () => {}, false) };
};

const count = (save: Save) => (save.essences ?? []).reduce((n, it) => n + stackCount(it), 0);

describe.skipIf(!tables)("Larzuk's Essence is used only from the use cursor (HOR-6175), lifted off its count beside the keys (HOR-8315)", () => {
  it('no plain pick-up off the count: nothing comes into the hand, so nothing moved about can socket an item by mistake', () => {
    const { save, stack, plate, actions } = inventory();
    actions.pickUp(stack, { essences: true });
    expect(save.cursor).toBeUndefined();
    expect(plate.sockets).toBeUndefined();
    expect(count(save)).toBe(5);
  });

  it('one lifted to use and put down on empty cells goes back into the count: none spent, none on the grid', () => {
    const { save, plate, stack, actions } = inventory();
    actions.liftEssence(stack);
    expect(save.cursor?.use).toBe(true);
    actions.putDown('inventory', { x: 0, y: 0 });
    expect(save.cursor).toBeUndefined();
    expect(plate.sockets).toBeUndefined();
    expect(count(save)).toBe(5);
    expect(save.inventoryByClass.amazon).toEqual([plate]);
  });

  it('one lifted to use and put down on a worn helm sockets it, one spent', () => {
    const { save, stack } = inventory();
    const helm: Item = rollBase('Cap', 'rare', 60, 90);
    save.equippedByClass = { amazon: { head: helm } };
    const worn = bareGame(save, 'amazon').gearActions('amazon', () => {}, false);
    worn.liftEssence(stack);
    worn.wear('head');
    expect(helm.sockets).toBe(1);
    expect(count(save)).toBe(4);
    expect(save.cursor).toBeUndefined();
  });

  it("one lifted to use (a click on its count, a finger's second tap) and put down on the plate sockets it, one spent", () => {
    const { save, stack, plate, actions } = inventory();
    actions.liftEssence(stack);
    expect(save.cursor?.use).toBe(true);
    actions.putDown('inventory', { x: 3, y: 0 });
    expect(plate.sockets).toBe(1);
    expect(count(save)).toBe(4);
    expect(save.cursor).toBeUndefined();
  });
});
