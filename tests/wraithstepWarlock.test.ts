// HOR-9495. D2R's Wraithstep carries +1 to one of the Warlock's three skill trees: its uniqueitems.txt row names
// skilltab-war, which D2R's properties.txt has none of but its propertygroups.txt has (PickMode 1, skilltab, ParMin 21,
// ParMax 23, ModMin 1, ModMax 1). In a game with D2R's Warlock ours rolls it too (d2rItems.ts WARLOCK_TAB_PROPS); a
// Wraithstep rolled before still reads as what its roll made (rollMatches, the pools put aside), and the leaderboard's
// and the online server's checks take both. The classic game's is in tests/d2rItems.test.ts.
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { describeItem, makeUnique, rollMatches, type Item } from '../src/game/items.ts';
import { itemTables, statMods, useItemStats } from '../src/game/itemStats.ts';
import { withoutWarlockPools } from '../src/game/classes/warlockInstalled.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { rollFault } from '../src/leaderboard/rolls.ts';
import { ITEM_STATS, WITH_STAFF_MODS } from './fixtures.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

// The row tools/item-stats.ts extracts from tools/d2r-items.ts (public/d2/itemstats.json), skilltab-war left out.
const WRAITHSTEP = {
  level: 67,
  props: [
    { stats: [{ stat: 'item_fastermovevelocity', func: 8 }], min: 30, max: 30 },
    { stats: [{ stat: 'item_fastergethitrate', func: 8 }], min: 20, max: 20 },
    { stats: [{ stat: 'armorclass', func: 1 }], min: 40, max: 60 },
    { stats: [{ stat: 'dexterity', func: 1 }], min: 10, max: 15 },
    { stats: [{ stat: 'energy', func: 1 }], min: 10, max: 15 },
  ],
};
// The Warlock's row of charstats.txt as warlock.json lays it over the seven (tools/warlock/rows.ts).
const WARLOCK = { code: 'war', allSkills: 'to Warlock Skill Levels', tabs: ['+%d to Demon Skills', '+%d to Eldritch Skills', '+%d to Chaos Skills'], only: '(Warlock Only)', blockFactor: 25 };
const TABLES = { ...WITH_STAFF_MODS, uniques: { ...ITEM_STATS.uniques, Wraithstep: WRAITHSTEP }, classes: [...ITEM_STATS.classes, WARLOCK] } as typeof WITH_STAFF_MODS;

const tabOf = (item: Item) => item.stats?.filter((s) => s.stat === 'item_addskill_tab');
const wraithstep = () => makeUnique({ name: 'Wraithstep', base: 'Mirrored Boots' }, 80, 85);

afterAll(() => useItemStats(null));
beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  useItemStats(TABLES);
});

test('Wraithstep rolls +1 to one of the Warlock’s trees, each of the three, and says so', () => {
  const boots = Array.from({ length: 120 }, wraithstep);
  for (const item of boots) {
    const tab = tabOf(item)!;
    expect(tab).toHaveLength(1);
    expect(tab[0].value).toBe(1);
    expect([21, 22, 23]).toContain(tab[0].param);
  }
  expect(new Set(boots.map((item) => tabOf(item)![0].param)).size).toBe(3);
  const demon = boots.find((item) => tabOf(item)![0].param === 21)!;
  expect(statMods(tabOf(demon)!)).toEqual([{ stat: 'skilltab21', value: 1 }]);
  const text = describeItem(demon, 'warlock').lines.map((line) => line.text);
  expect(text).toContain('+1 to Demon Skills (Warlock Only)');
}, 30_000);

test('a Wraithstep is what its roll made, one rolled before the fix too, and the checks take both', () => {
  const now = Array.from({ length: 40 }, wraithstep);
  const before = Array.from({ length: 40 }, () => withoutWarlockPools(wraithstep));
  for (const item of before) expect(tabOf(item)).toEqual([]);
  for (const item of [...now, ...before]) {
    expect(rollMatches(item)).toBe(true);
    expect(rollFault(packItem(item)!, itemTables())).toBeNull();
  }
  // An edited one is not: +2, or a tree its seed didn't roll.
  const edited = structuredClone(now[0]);
  edited.stats = edited.stats!.map((s) => (s.stat === 'item_addskill_tab' ? { ...s, value: 2 } : s));
  expect(rollMatches(edited)).toBe(false);
  expect(rollFault(packItem(edited)!, itemTables())).not.toBeNull();
  const otherTree = structuredClone(now[0]);
  otherTree.stats = otherTree.stats!.map((s) => (s.stat === 'item_addskill_tab' ? { ...s, param: s.param === 21 ? 22 : 21 } : s));
  expect(rollMatches(otherTree)).toBe(false);
}, 30_000);

test("the leaderboard's own check takes it on the hosted tables, which hold the row without it", () => {
  const hosted = { uniques: { Wraithstep: WRAITHSTEP } };
  expect(rollFault(packItem(wraithstep())!, hosted)).toBeNull();
  // Only one of his three trees: +1 to the Amazon's Bow and Crossbow Skills (tab 0) is none of its rolls.
  const amazon = wraithstep();
  amazon.stats = amazon.stats!.map((s) => (s.stat === 'item_addskill_tab' ? { ...s, param: 0 } : s));
  expect(rollFault(packItem(amazon)!, hosted)).not.toBeNull();
});
