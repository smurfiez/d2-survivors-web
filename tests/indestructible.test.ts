// HOR-5632: D2's indestruct property (properties.txt func 20) sets no stat, only the item's durability to none, which
// D2 1.14d's box reads as "Indestructible" after the item's properties. The extraction marks the rows that have it
// (Ethereal Edge, Ghostflame, Stormshield, Aldur's Advance, Eternity...), and the box says so where the base has
// durability to lose.
import { afterEach, describe, expect, test } from 'vitest';
import { describeItem, makeUnique } from '../src/game/items.ts';
import { indestructibleRow, useItemStats } from '../src/game/itemStats.ts';
import { ITEM_STATS } from './fixtures.ts';
import { extracted } from './itemStatsExtract.ts';

const PROPERTIES: Record<string, string>[] = [
  { code: 'dmg%', func1: '7', stat1: 'item_maxdamage_percent', func2: '8', stat2: 'item_mindamage_percent' },
  { code: 'indestruct', func1: '20' },
  { code: 'ethereal', func1: '23' },
];
const STATS: Record<string, string>[] = [{ Stat: 'item_maxdamage_percent', ID: '17' }, { Stat: 'item_mindamage_percent', ID: '18' }];

afterEach(() => useItemStats(null));

describe("D2's Indestructible (HOR-5632)", () => {
  test("the extraction marks a uniqueitems.txt row with indestruct, and only it: Ethereal Edge's, not The Gnasher's", () => {
    const row = (index: string, ...codes: string[]) => ({ index, enabled: '1', 'lvl req': '74', ...Object.fromEntries(codes.flatMap((code, i) => [[`prop${i + 1}`, code], [`min${i + 1}`, '150'], [`max${i + 1}`, '180']])) });
    const json = extracted(
      { properties: PROPERTIES, itemstatcost: STATS, uniqueitems: [row('Ethereal Edge', 'dmg%', 'ethereal', 'indestruct'), row('The Gnasher', 'dmg%')] },
      { 'Ethereal Edge': ['Ethereal Edge', 'Silver-edged Axe'], 'The Gnasher': ['The Gnasher', 'Hand Axe'] },
    );
    expect(json.uniques['Ethereal Edge'].indestructible).toBe(true);
    expect(json.uniques['The Gnasher'].indestructible).toBeUndefined();
    // Its other properties as before: indestruct and ethereal set no stat.
    expect(json.uniques['Ethereal Edge'].props).toHaveLength(1);
  });

  test('the box says "Indestructible" after its properties, before "Ethereal (Cannot be Repaired)"; a plain unique has neither', () => {
    const enhanced = { stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: 155, max: 155 };
    useItemStats({
      ...ITEM_STATS,
      uniques: { ...ITEM_STATS.uniques, 'Ethereal Edge': { level: 74, props: [enhanced], indestructible: true }, 'The Gnasher': { level: 7, props: [enhanced] } },
    });
    const lines = (name: string) => describeItem(makeUnique({ name, base: 'Silver-edged Axe' }, 30, 99), 'barbarian', 30).lines.map((l) => l.text);
    expect(lines('Ethereal Edge').slice(-2)).toEqual(['Indestructible', 'Ethereal (Cannot be Repaired)']);
    expect(indestructibleRow('unique', 'Ethereal Edge')).toBe(true);
    expect(lines('The Gnasher')).not.toContain('Indestructible');
    expect(indestructibleRow('unique', 'The Gnasher')).toBe(false);
  });

  test('tables older than it mark none, and no box says it', () => {
    useItemStats(ITEM_STATS);
    expect(indestructibleRow('unique', 'Ethereal Edge')).toBe(false);
    expect(describeItem(makeUnique({ name: 'Ethereal Edge', base: 'Silver-edged Axe' }, 30, 99), 'barbarian', 30).lines.map((l) => l.text)).not.toContain('Indestructible');
  });
});
