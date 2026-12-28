// HOR-5679: Oath's box read "Magic Absorb", bare, on the desktop app. D2R rewords item_absorbmagic to its descfunc 19
// (a string with the value in it) and keeps 1.14's string, "Magic Absorb", which has none: its siblings item_absorbfire,
// item_absorblight and item_absorbcold are pinned back to 1.14's descfunc 1 at extraction (tools/casc/pins.ts), and
// item_absorbmagic was in neither that list nor the game's own (itemStats.ts D2R_REWORDED). D2 1.14 words it
// "+N Magic Absorb" (descfunc 1, descval 1), on Oath, Spirit and Crescent Moon alike.
import { afterEach, describe, expect, test } from 'vitest';
import { describeStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ITEM_STATS } from './fixtures.ts';

const MAGIC_ABSORB = { priority: 33, pos: 'Magic Absorb', neg: 'Magic Absorb', str2: '' };
const tables = (func: number, val: number): ItemStatData => ({
  ...ITEM_STATS,
  stats: { ...ITEM_STATS.stats, item_absorbmagic: { ...MAGIC_ABSORB, func, val } },
});

afterEach(() => useItemStats(null));

describe("Magic Absorb's line carries its number from either install's tables (HOR-5679)", () => {
  test.each([
    ['1.14', 1, 1],
    ['D2R', 19, 0],
  ])("from %s's itemstatcost.txt it reads +N Magic Absorb, as D2 1.14's box", (_, func, val) => {
    useItemStats(tables(func, val));
    expect(describeStats([{ stat: 'item_absorbmagic', value: 12 }], 60).map((l) => l.text)).toEqual(['+12 Magic Absorb']);
  });
});
