// HOR-4921: a runeword on a class base keeps the base's automagic mod, as D2 1.14d rolls one on the normal item its runes
// go in (automagic.txt by the base's auto prefix, on an inferior, normal or superior item as on a magic one): Spirit in a
// Sacred Targe has its all resistances, Rhyme in a voodoo head its poison. It's rolled after the runeword's stats and
// defense, so a seed's stay; it's kept as it loads, packed beside its stats for the leaderboard, and held there to the
// most an automagic stat rolls.
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { describeItem, gearTotals, makeRuneword, readItem, rollMatches, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNES, RUNEWORDS } from '../src/game/runewordList.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { ITEM_STATS } from './fixtures.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
// runes.txt's Spirit (part of its row) and a shield's Tal (gems.txt), and the bases' sockets.
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  runewords: { Spirit: { name: 'Spirit', props: [one('item_allskills', 2), one('vitality', 22)] } },
  runes: { ...Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])), Tal: { weapon: [], helm: [], shield: [one('poisonresist', 35)] } },
  bases: { ...ITEM_STATS.bases, 'Sacred Targe': { sockets: [3, 4, 4] }, Monarch: { defense: [133, 148], sockets: [3, 4, 4] } },
};
const spirit = (base: string, ilvl = 85) => makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, base, false, 10, ilvl);
/** A Spirit in a Sacred Targe whose automagic row is all resistances (an auric shield's other rows are Attack Rating with Enhanced Damage). */
function resistTarge(): Item {
  for (let i = 0; i < 200; i++) {
    const item = spirit('Sacred Targe');
    if (item.mods.some((m) => m.auto && m.stat === 'fireResist')) return item;
  }
  throw new Error('no all-resistances roll in 200');
}
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
const RESISTS = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'];

afterAll(() => {
  useItemStats(null);
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
});
beforeEach(() => useItemStats(TABLES));

describe("a runeword on a class base keeps the base's automagic mod (HOR-4921)", () => {
  test('Spirit in a Sacred Targe has its all resistances, one roll on all four; in a Monarch none', () => {
    // Every one has an automagic row's mods.
    for (let i = 0; i < 20; i++) expect(spirit('Sacred Targe').mods.filter((m) => m.auto).map((m) => m.stat)).toEqual(expect.arrayContaining([expect.stringMatching(/Resist$|^attackRatingPoints$|^enhancedDamage$/)]));
    const targe = resistTarge();
    const auto = targe.mods.filter((m) => m.auto);
    expect(auto.map((m) => m.stat)).toEqual(RESISTS);
    expect(new Set(auto.map((m) => m.value)).size).toBe(1);
    expect(auto[0].value).toBeGreaterThanOrEqual(5);
    expect(spirit('Monarch').mods.some((m) => m.auto)).toBe(false);
    // The hero has them, and the box adds them to Tal's Poison Resist, as D2's sums them.
    expect(gearTotals({ shield: targe }).fireResist).toBe(auto[0].value);
    const lines = describeItem(targe, 'paladin', 90).lines.map((l) => l.text);
    expect(lines).toContain(`Fire Resist +${auto[0].value}%`);
    expect(lines).toContain(`Poison Resist +${35 + auto[0].value}%`);
  });

  test('saved and loaded it keeps them, and its seed rolls the same item', () => {
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    try {
      const targe = resistTarge();
      const loaded = readItem(copy(targe))!;
      expect(loaded.mods.filter((m) => m.auto)).toEqual(targe.mods.filter((m) => m.auto));
      expect(rollMatches(loaded)).toBe(true);
    } finally {
      (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
    }
  });

  test('the leaderboard gets them beside its stats and holds them to an automagic row', () => {
    const targe = resistTarge();
    const packed = packItem(targe)!;
    expect(packed.m!.map(([stat, , flags]) => [stat, flags])).toEqual(RESISTS.map((stat) => [stat, 2]));
    expect(readItem(unpackItem(packed))!.mods.filter((m) => m.auto).map((m) => m.stat)).toEqual(RESISTS);
    const tables: ItemTables = { uniques: TABLES.uniques, runewords: TABLES.runewords, runes: TABLES.runes };
    expect(rollProblem(packed, tables)).toBeNull();
    // An affix's mod on it, or a resistance past the most any row rolls, is no drop's.
    expect(rollProblem({ ...packed, m: [['fireResist', 30]] }, tables)).toMatch(/no automagic row/);
    expect(rollProblem({ ...packed, m: [['fireResist', 500, 2]] }, tables)).toMatch(/past its most/);
    expect(packItem(spirit('Monarch'))!.m).toBeUndefined();
  });
});
