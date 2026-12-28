// HOR-6788 (the owner, 8 Nov; Discord +30 and +26): "+N to All Resistances" and "+N to all Attributes" are four alike
// stats from one roll, which D2's box words as one line. A temper raised one of the four and split the line; now the
// four are one temper line, raised together by 20% of the roll. Tempers already held on one of the four fold into the
// whole as they're read, and the item's stored Forge state keeps its keys, the leaderboard service's alike.
import { describe, expect, test } from 'vitest';
import { heldByLine, packedTemperLines, temperedList, temperLines, type RawLine } from '../src/leaderboard/forge.ts';
import { readItem, type Item } from '../src/game/items.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';

const resAll = (v: number): RawLine[] => ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value: v }));
const allStats = (v: number): RawLine[] => ['strength', 'energy', 'dexterity', 'vitality'].map((stat) => ({ stat, value: v }));

describe('a whole is one temper line', () => {
  test("res-all's four D2 stats, in its roll's order, are one line keyed by the first", () => {
    const list = [{ stat: 'item_fastercastrate', value: 20 }, ...resAll(15), { stat: 'maxhp', value: 40 }];
    expect(temperLines(list, true)).toEqual([
      { key: 's0', kind: 'amount', at: [0] },
      { key: 's1', kind: 'amount', at: [1, 2, 3, 4] },
      { key: 's5', kind: 'amount', at: [5] },
    ]);
  });

  test("all-stats' four are one line too", () => {
    expect(temperLines(allStats(5), true)).toEqual([{ key: 's0', kind: 'amount', at: [0, 1, 2, 3] }]);
  });

  test("a rare's res-all mods are one line, its own Fire Resist affix beside them another", () => {
    const mods: RawLine[] = [
      { stat: 'damageReduction', value: 30, implicit: true },
      ...['fireResist', 'coldResist', 'lightningResist', 'poisonResist'].map((stat) => ({ stat, value: 12 })),
      { stat: 'fireResist', value: 25 },
    ];
    expect(temperLines(mods, false)).toEqual([
      { key: 'm1', kind: 'amount', at: [1, 2, 3, 4] },
      { key: 'm5', kind: 'amount', at: [5] },
    ]);
  });

  test("four resistances that aren't alike, or aren't side by side, stay lines of their own", () => {
    const unlike = [{ stat: 'fireresist', value: 15 }, { stat: 'lightresist', value: 15 }, { stat: 'coldresist', value: 20 }, { stat: 'poisonresist', value: 15 }];
    expect(temperLines(unlike, true)).toHaveLength(4);
    const apart = [{ stat: 'fireresist', value: 15 }, { stat: 'maxhp', value: 40 }, { stat: 'lightresist', value: 15 }, { stat: 'coldresist', value: 15 }, { stat: 'poisonresist', value: 15 }];
    expect(temperLines(apart, true)).toHaveLength(5);
    // A drawback's four are never tempered.
    expect(temperLines(resAll(-10), true)).toEqual([]);
  });

  test('a temper raises all four by 40% of the roll (HOR-7514)', () => {
    expect(temperedList(resAll(15), true, { t: { s0: 2 } }).map((l) => l.value)).toEqual([27, 27, 27, 27]);
    expect(temperedList(allStats(5), true, { t: { s0: 1 } }).map((l) => l.value)).toEqual([7, 7, 7, 7]);
  });
});

describe('tempers held on one of the four before (the owner: "fold into the whole line")', () => {
  test('count on the whole, with any on the whole itself', () => {
    const lines = temperLines(resAll(15), true);
    expect(heldByLine(lines, { t: { s2: 3, s0: 1 } })).toEqual({ s0: 4 });
    expect(temperedList(resAll(15), true, { t: { s2: 3 } }).map((l) => l.value)).toEqual([33, 33, 33, 33]);
    expect(temperedList(resAll(15), true, { t: { s2: 3, s0: 1 } }).map((l) => l.value)).toEqual([39, 39, 39, 39]);
  });

  test('a key on no line stays as it is, and a mod list folds as a stat list does', () => {
    expect(heldByLine(temperLines(resAll(15), true), { t: { m3: 2, s9: 1 } })).toEqual({ m3: 2, s9: 1 });
    const mods: RawLine[] = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'].map((stat) => ({ stat, value: 10 }));
    expect(temperedList(mods, false, { t: { m3: 1 } }).map((l) => l.value)).toEqual([14, 14, 14, 14]);
  });

  test("an old save's item keeps its stored keys through a save and the leaderboard's record", () => {
    const item = {
      id: 'chains',
      name: 'Chains of Honor',
      base: 'Archon Plate',
      type: 'body',
      rarity: 'runeword',
      level: 85,
      mods: [],
      stats: [{ stat: 'item_allskills', value: 2 }, ...resAll(65)],
      forge: { t: { s3: 2 } },
    } as unknown as Item;
    const read = readItem(JSON.parse(JSON.stringify(item)));
    expect(read?.forge).toEqual({ t: { s3: 2 } });
    const packed = packItem(item)!;
    expect(unpackItem(packed).forge).toEqual({ t: { s3: 2 } });
    // The service reads the same one line off its record, keyed as the game keys it.
    expect(packedTemperLines(packed).map((l) => [l.key, l.at])).toEqual([
      ['s0', [0]],
      ['s1', [1, 2, 3, 4]],
    ]);
  });
});
