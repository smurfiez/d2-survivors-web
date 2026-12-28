// HOR-4305 (HOR-4296, HOR-4281, HOR-4342, HOR-4348): Fortitude's "+X to Life (Based on Character Level)" read 0 at
// level 99. runes.txt gives its item_hp_perlevel (func 17) no par, only min 8 and max 12, and the roll took func 17's
// value from par alone. D2 1.14d rolls a func-17 line with no par between its min and max, as any other: 1 to 1.5 life
// a level. Leaf's defense a level, Griswold's Valor's cold absorb (HOR-4109) and five cold lengths had the same 0.
// One dropped before keeps its 0 in the save: as it's read, the line is rolled again from the item's seed, so it's the
// number its roll makes now and still reads legit.
// HOR-4352: the menus' item boxes read per-level lines at level 1, so a level 99's Bul-Kathos' Wedding Band said +0.
// HOR-4341: Famine's Enhanced Damage, its own 270-320% and Ohm's 50%, read +356% beside [270-320] with Alt held.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { describeItem, makeRuneword, readItem, rollMatches, type Item } from '../src/game/items.ts';
import { itemRanges, rangeKey, rollRunewordStats, unparredPlaces, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNES, RUNEWORDS } from '../src/game/runewordList.ts';
import { ITEM_STATS } from './fixtures.ts';
import { drawFrom, seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });

// runes.txt's Fortitude and Famine, their own lines these tests read, and Ohm's Enhanced Damage in a weapon.
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  runewords: {
    Fortitude: { name: 'Fortitude', props: [{ stats: [{ stat: 'item_hp_perlevel', func: 17 }], min: 8, max: 12 }, one('fireresist', 25, 30)] },
    Famine: {
      name: 'Famine',
      props: [{ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: 270, max: 320 }, one('item_preventheal', 1)],
    },
  },
  runes: {
    ...Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])),
    Ohm: { weapon: [{ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: 50, max: 50 }], helm: [], shield: [] },
  },
  bases: { ...ITEM_STATS.bases, 'Mage Plate': { defense: [225, 261], str: 55, sockets: [3, 4, 4] }, 'Berserker Axe': { str: 138, dex: 59, sockets: [4, 5, 6] } },
};

const seeds = (on: boolean) => ((globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = on);
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
const lifePerLevel = (item: Item) => item.stats?.find((s) => s.stat === 'item_hp_perlevel')?.value;

afterAll(() => useItemStats(null));
beforeEach(() => useItemStats(TABLES));
afterEach(() => seeds(false));

describe('a func-17 line with no par (HOR-4305)', () => {
  test('rolls between its min and max, as D2 1.14d rolls it: Fortitude 1 to 1.5 life a level', () => {
    const rolled = new Set<number>();
    seedRandom(4305);
    for (let i = 0; i < 200; i++) rolled.add(rollRunewordStats('Fortitude', def('Fortitude').runes, 'helm', 60)!.find((s) => s.stat === 'item_hp_perlevel')!.value);
    expect([...rolled].sort((a, b) => a - b)).toEqual([8, 9, 10, 11, 12]);
    expect(unparredPlaces('runeword', 'Fortitude')).toEqual([{ index: 0, stat: 'item_hp_perlevel', min: 8, max: 12 }]);
  });

  test('its box reads it at her level: 12 eighths at 99 is +148', () => {
    // Every draw its most.
    drawFrom(Math.random).mockReturnValue(0.9999);
    const item = makeRuneword(def('Fortitude'), 'Mage Plate', false, 60, 60);
    expect(lifePerLevel(item)).toBe(12);
    expect(describeItem(item, 'barbarian', 99).lines.map((l) => l.text)).toContain('+148 to Life (Based on Character Level)');
  });

  test("one saved with the 0 rolls it again from its seed as it's read: the same number, still legit", () => {
    seeds(true);
    for (let i = 0; i < 20; i++) {
      const item = makeRuneword(def('Fortitude'), 'Mage Plate', false, 60, 60);
      const old = copy(item);
      old.stats = old.stats!.map((s) => (s.stat === 'item_hp_perlevel' ? { ...s, value: 0 } : s));
      old.mods = old.mods.map((m) => (m.stat === 'lifePerLevel' ? { ...m, value: 0 } : m));
      const read = readItem(copy(old))!;
      expect(lifePerLevel(read)).toBe(lifePerLevel(item));
      expect(read.mods).toEqual(item.mods);
      expect(rollMatches(read)).toBe(true);
    }
  });

  test('one with no seed rolls it anew, between its min and max; one rolled since keeps its number', () => {
    const old = copy(makeRuneword(def('Fortitude'), 'Mage Plate', false, 60, 60));
    delete old.roll;
    old.stats = old.stats!.map((s) => (s.stat === 'item_hp_perlevel' ? { ...s, value: 0 } : s));
    const read = readItem(copy(old))!;
    expect(lifePerLevel(read)).toBeGreaterThanOrEqual(8);
    expect(lifePerLevel(read)).toBeLessThanOrEqual(12);
    expect(read.mods.find((m) => m.stat === 'lifePerLevel')?.value).toBe(lifePerLevel(read));
    const kept = readItem(copy(read))!;
    expect(lifePerLevel(kept)).toBe(lifePerLevel(read));
  });
});

describe("Famine's Enhanced Damage (HOR-4341)", () => {
  test("its range is its own roll's moved by Ohm's 50%, as its line sums them: [320-370]", () => {
    expect(itemRanges('Famine', 'runeword', def('Famine').runes, 'weapon').get(rangeKey('item_maxdamage_percent'))).toEqual([320, 370]);
    // Without its runes, its own row's alone.
    expect(itemRanges('Famine', 'runeword').get(rangeKey('item_maxdamage_percent'))).toEqual([270, 320]);
    seedRandom(4341);
    const item = makeRuneword(def('Famine'), 'Berserker Axe', false, 60, 60);
    const line = describeItem(item, 'barbarian', 99).lines.find((l) => /Enhanced Damage/.test(l.text))!;
    expect(line.text).toBe(`+${item.stats!.find((s) => s.stat === 'item_maxdamage_percent')!.value + 50}% Enhanced Damage`);
    expect(line.range).toBe('[320-370]');
  });
});

describe('the menus read her items at her level (HOR-4352)', () => {
  const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
  test('the character screen and the trade windows between runs take the level her next run starts at', () => {
    expect(game).toContain('const level = live ? p.level : nextHeroLevel(this.save, p.cls);');
    expect(game).toContain('charmLines: charmTotalsLines(charmsOf(this.save, p.cls), p.cls, level),');
    expect(game).toContain('return live ? this.world.player.level : nextHeroLevel(this.save, cls);');
  });
});

const REAL_TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(REAL_TABLES))('with the real tables', () => {
  beforeEach(() => useItemStats(JSON.parse(new TextDecoder().decode(readFileSync(REAL_TABLES))) as ItemStatData));

  test("every func-17 line with no par rolls in its range, never the 0 it did: Fortitude's, Leaf's, Griswold's Valor's", () => {
    const lines = [
      ...['Fortitude', 'Leaf', 'Harmony', 'Lawbringer', 'Voice of Reason'].map((name) => ['runeword', name] as const),
      ...["Baranar's Star", "The Reaper's Toll"].map((name) => ['unique', name] as const),
      ['set', "Griswold's Valor"] as const,
    ];
    expect(unparredPlaces('runeword', 'Fortitude').map((p) => [p.stat, p.min, p.max])).toEqual([['item_hp_perlevel', 8, 12]]);
    expect(unparredPlaces('runeword', 'Leaf').map((p) => [p.stat, p.min, p.max])).toEqual([['item_armor_perlevel', 16, 16]]);
    expect(unparredPlaces('set', "Griswold's Valor").map((p) => [p.stat, p.min, p.max])).toEqual([['item_absorb_cold_perlevel', 2, 2]]);
    for (const [rarity, name] of lines) expect([name, unparredPlaces(rarity, name).length]).toEqual([name, 1]);
  });

  test('Famine reads [320-370] Enhanced Damage, the 320-370% D2 gives it', () => {
    expect(itemRanges('Famine', 'runeword', def('Famine').runes, 'weapon').get(rangeKey('item_maxdamage_percent'))).toEqual([320, 370]);
  });
});
