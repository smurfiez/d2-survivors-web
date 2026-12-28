// A modified client's loot filter (HOR-8389): a filter sent with `modSellMagic` and `modSellRare`, values no
// build of ours makes, which the server's read drops as nothing. They're named, for the run's whole replay.
import { describe, expect, test } from 'vitest';
import { oddLootValues } from '../src/game/lootFilter.ts';
import { oddValues } from '../src/game/online/actionCheck.ts';

describe("a loot filter's values no build of ours makes (HOR-8389)", () => {
  test('names each line whose value is none of ours, and nothing for our own filters', () => {
    expect(oddLootValues({ other: 'modSellMagic', magic: 'sell', rare: 'modSellRare' })).toEqual(['other modSellMagic', 'rare modSellRare']);
    expect(oddLootValues({ magic: 'hidesell', collected: 'better', charm: 'keep', ethOnly: { runeword: true } })).toEqual([]);
    // A line another build has and this one doesn't, with a value of ours, is none of a mod's.
    expect(oddLootValues({ trophy: 'keep' })).toEqual([]);
    expect(oddLootValues(null)).toEqual([]);
  });

  test("an action's: a loot filter's alone, the action read all the same", () => {
    expect(oddValues({ kind: 'lootFilter', filter: { charm: 'modSellMagic' } })).toEqual(['lootFilter charm modSellMagic']);
    expect(oddValues({ kind: 'lootFilter', filter: { magic: 'sell' } })).toEqual([]);
    expect(oddValues({ kind: 'sell', cls: 'sorceress', item: 'x' })).toEqual([]);
  });
});
