// HOR-5125: a set item whose setitems.txt add func is 0 (Trang-Oul's Claws, Civerb's Cudgel) has its aprop bonuses
// always on in D2 1.14d, applied with its own properties (the partial bonuses' state 0, as its props'), whatever else of
// its set is worn: Trang-Oul's Claws carry +25% to Poison Skill Damage. The extraction dropped them, as bonuses that never
// turn on. They roll after its own and draw no random number, so a seed's other numbers and defense don't move, and
// one saved without them gets them as it loads.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { gearTotals, makeSetItem, readItem, rollMatches, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { ITEM_STATS } from './fixtures.ts';
import { extracted } from './itemStatsExtract.ts';
import { seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
// setitems.txt's Trang-Oul's Claws: Defense 30, FCR 20, Cold Resist 30, +2 to Curses, and add func 0's aprop3a.
const CLAWS = { level: 45, props: [one('armorclass', 30), one('item_fastercastrate', 20), one('coldresist', 30)] };
const OLD: ItemStatData = { ...ITEM_STATS, setItems: { ...ITEM_STATS.setItems, "Trang-Oul's Claws": CLAWS } };
const NEW: ItemStatData = { ...ITEM_STATS, setItems: { ...ITEM_STATS.setItems, "Trang-Oul's Claws": { ...CLAWS, alwaysOn: [one('passive_pois_mastery', 25)] } } };
const claws = () => makeSetItem(SET_ITEMS.find((s) => s.name === "Trang-Oul's Claws")!, 30, 45);
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));

afterEach(() => useItemStats(null));
afterAll(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
});

describe("add func 0's always-on bonuses (HOR-5125)", () => {
  test("the extraction keeps add func 0's aprops as always on, and add func 2's as green bonuses", () => {
    const props: Record<string, string>[] = [
      { code: 'ac', func1: '1', stat1: 'armorclass' },
      { code: 'extra-pois', func1: '1', stat1: 'passive_pois_mastery' },
      { code: 'regen', func1: '1', stat1: 'hpregen' },
    ];
    const row = (index: string, addFunc: string, aprop: string, value: string) => ({ index, 'add func': addFunc, 'lvl req': '45', prop1: 'ac', min1: '30', max1: '30', aprop3a: aprop, amin3a: value, amax3a: value });
    const json = extracted(
      { properties: props, itemstatcost: [{ Stat: 'armorclass' }, { Stat: 'passive_pois_mastery' }, { Stat: 'hpregen' }], setitems: [row("Trang-Oul's Claws", '', 'extra-pois', '25'), row("Trang-Oul's Wing", '2', 'regen', '15')] },
      {},
      { "Trang-Oul's Claws": ["Trang-Oul's Claws", 'Heavy Bracers'], "Trang-Oul's Wing": ["Trang-Oul's Wing", 'Cantor Trophy'] },
    );
    expect(json.setItems!["Trang-Oul's Claws"].alwaysOn).toEqual([one('passive_pois_mastery', 25)]);
    expect(json.setItems!["Trang-Oul's Claws"].bonus).toBeUndefined();
    expect(json.setItems!["Trang-Oul's Wing"].alwaysOn).toBeUndefined();
    expect(json.setItems!["Trang-Oul's Wing"].bonusBy).toBe('count');
  });

  test("Trang-Oul's Claws give +25% to Poison Skill Damage worn alone, without the rest of their set", () => {
    useItemStats(NEW);
    const item = claws();
    expect(item.stats).toContainEqual({ stat: 'passive_pois_mastery', value: 25 });
    expect(gearTotals({ gloves: item }).poisonMastery).toBe(25);
    useItemStats(OLD);
    expect(gearTotals({ gloves: claws() }).poisonMastery ?? 0).toBe(0);
  });

  describe('seeded', () => {
    beforeEach(() => {
      (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    });

    test("a seed rolls the same defense and own stats as before, and one saved without the bonus gets it as it loads", () => {
      useItemStats(OLD);
      seedRandom(5125);
      const before = claws();
      useItemStats(NEW);
      seedRandom(5125);
      const after = claws();
      expect(after.defense).toBe(before.defense);
      expect(after.stats!.slice(0, before.stats!.length)).toEqual(before.stats);
      expect(rollMatches(after)).toBe(true);
      const loaded = readItem(copy(before))!;
      expect(loaded.stats).toEqual(after.stats);
      expect(rollMatches(loaded)).toBe(true);
    });
  });

  test("the leaderboard holds it to its row and its always-on bonus, which an older row lacks", () => {
    useItemStats(NEW);
    const packed = packItem(claws())!;
    const tables = (data: ItemStatData): ItemTables => ({ uniques: data.uniques, setItems: data.setItems });
    expect(rollProblem(packed, tables(NEW))).toBeNull();
    expect(rollProblem(packed, tables(OLD))).toMatch(/passive_pois_mastery 25 outside its row|more stats than its row/);
  });
});
