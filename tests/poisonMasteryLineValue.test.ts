// HOR-6442: Bramble's "+N% to Poison Skill Damage" read with no number on a D2R extraction (the desktop app, Korean).
// D2R rewords the four element masteries to its descfunc 19 (a string with the value in it) and keeps 1.14's string,
// which has none. The extraction puts 1.14's wording back for the fire, lightning and cold masteries
// (tools/casc/pins.ts), and passive_pois_mastery was in neither that list nor the game's own (itemStats.ts
// D2R_REWORDED). D2 1.14 words it "+N% to Poison Skill Damage" (descfunc 4, descval 1): Bramble's and Trang-Oul's
// Claws' line.
import { afterEach, describe, expect, test } from 'vitest';
import { describeStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ITEM_STATS } from './fixtures.ts';

const POISON_MASTERY = { priority: 88, pos: 'to Poison Skill Damage', neg: 'to Poison Skill Damage', str2: '' };
const tables = (func: number, val: number): ItemStatData => ({
  ...ITEM_STATS,
  stats: { ...ITEM_STATS.stats, passive_pois_mastery: { ...POISON_MASTERY, func, val } },
});

afterEach(() => useItemStats(null));

describe("the poison mastery line carries its number from either install's tables (HOR-6442)", () => {
  test.each([
    ['1.14', 4, 1],
    ['D2R', 19, 0],
  ])("from %s's itemstatcost.txt it reads +N% to Poison Skill Damage, as D2 1.14's box", (_, func, val) => {
    useItemStats(tables(func, val));
    expect(describeStats([{ stat: 'passive_pois_mastery', value: 39 }], 60).map((l) => l.text)).toEqual(['+39% to Poison Skill Damage']);
  });
});
