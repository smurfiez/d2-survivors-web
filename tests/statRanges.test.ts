// HOR-3192 (Discord, 9 votes): an item box shows what each rolled line could roll, "[10-30]", while Alt is held, on
// the Shift compare, or with Options' STAT RANGES on. A unique's and a set item's from their D2 rows (itemStats.ts
// propRanges); a magic or rare item's from the affix it rolled (items.ts modRange), which the item doesn't keep.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { describeStats, propRanges, rangeKey, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { baseList, describeItem, makeUnique, rollBase, uniqueList } from '../src/game/items.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

describe("a unique's ranges, from its D2 row", () => {
  beforeEach(() => useItemStats(ITEM_STATS));
  afterEach(() => useItemStats(null));

  test('a rolled stat has its prop\'s min and max; a fixed one, a per-level one, a charge and a stat set twice have none', () => {
    const one = (stat: string, min: number, max = min, par?: number, func = 1) => ({ stats: [{ stat, func }], min, max, ...(par !== undefined && { par }) });
    const ranges = propRanges([
      one('item_magicbonus', 10, 30),
      one('strength', 5),
      one('item_hp_perlevel', 0, 0, 12, 17),
      one('item_charged_skill', 30, 5, 95, 19),
      one('dexterity', 1, 5),
      one('dexterity', 2, 4),
      { stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: 180, max: 230 },
    ]);
    expect(ranges.get(rangeKey('item_magicbonus'))).toEqual([10, 30]);
    expect(ranges.has(rangeKey('strength'))).toBe(false);
    expect(ranges.has(rangeKey('item_hp_perlevel'))).toBe(false);
    expect([...ranges.keys()].some((k) => k.startsWith('item_charged_skill'))).toBe(false);
    expect(ranges.has(rangeKey('dexterity'))).toBe(false);
    expect(ranges.get(rangeKey('item_maxdamage_percent'))).toEqual([180, 230]);
  });

  test("a line takes its stats' range, Enhanced Damage its one roll", () => {
    const lines = describeStats(
      [
        { stat: 'item_magicbonus', value: 23 },
        { stat: 'item_maxdamage_percent', value: 200 },
        { stat: 'item_mindamage_percent', value: 200 },
        { stat: 'item_allskills', value: 1 },
      ],
      1,
      new Map([
        [rangeKey('item_magicbonus'), [10, 30]],
        [rangeKey('item_maxdamage_percent'), [180, 230]],
      ]),
    );
    expect(lines.find((l) => /Magic Items/.test(l.text))?.range).toBe('[10-30]');
    expect(lines.find((l) => /Enhanced Damage/.test(l.text))?.range).toBe('[180-230]');
    expect(lines.find((l) => /All Skills/.test(l.text))?.range).toBeUndefined();
    // Without ranges given (the leaderboard's boxes, every caller before), none.
    expect(describeStats([{ stat: 'item_magicbonus', value: 23 }], 1).every((l) => l.range === undefined)).toBe(true);
  });
});

const REAL_TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(REAL_TABLES))('with the real tables', () => {
  beforeEach(() => useItemStats(JSON.parse(new TextDecoder().decode(readFileSync(REAL_TABLES))) as ItemStatData));
  afterEach(() => useItemStats(null));

  test("Harlequin Crest's box: its rolled lines ranged, its fixed ones not", () => {
    const def = uniqueList().find((u) => u.name === 'Harlequin Crest')!;
    const box = describeItem(makeUnique(def, 62, 99), 'sorceress', 90);
    const range = (re: RegExp) => box.lines.find((l) => re.test(l.text))?.range;
    // D2 1.14: Damage Reduced by 10% fixed; Magic Find 50% fixed; Defense +98-141 (armorclass) rolls.
    expect(range(/Magic Items/)).toBeUndefined();
    expect(box.lines.filter((l) => l.range).every((l) => /^\[-?\d+--?\d+\]$/.test(l.range!))).toBe(true);
  });

  test("a magic or rare item's every ranged line holds the number it shows, from the affix it rolled", () => {
    seedRandom(7);
    const bases = baseList().filter((b) => b.type !== 'charm');
    let ranged = 0;
    let lines = 0;
    for (let i = 0; i < 400; i++) {
      const base = bases[i % bases.length];
      const item = rollBase(base.name, i % 2 ? 'rare' : 'magic', 40, 85);
      for (const line of describeItem(item, 'barbarian', 40).lines) {
        // Not a roll: the base's own, and a weapon's damage its properties raise.
        if (line.implicit || /^(One|Two)-Hand Damage/.test(line.text)) continue;
        lines++;
        if (!line.range) continue;
        ranged++;
        // "+23 to Life [20-30]": the line's number lies in its range; an element's "Adds 5-[8-12]" its max in the second.
        // A minus only where it isn't a range's dash ("1-449").
        const numbers = [...line.text.matchAll(/(?<!\d)-?\d+/g)].map((m) => Number(m[0]));
        const at = line.range.startsWith('[') ? 0 : 1;
        const [low, high] = /\[(-?\d+)-(-?\d+)\]/.exec(line.range)!.slice(1).map(Number);
        const shown = numbers[at];
        const what = `${item.name}: ${line.text} ${line.range}`;
        expect(shown, what).toBeGreaterThanOrEqual(Math.min(low, high));
        expect(shown, what).toBeLessThanOrEqual(Math.max(low, high));
      }
    }
    // Most rolled lines find their affix.
    expect(ranged / lines).toBeGreaterThan(0.6);
  });
});
