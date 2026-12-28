// HOR-1307: a unique weapon's damage line ("One-Hand Damage: …", "Two-Hand Damage: …") counts its per-level damage at
// the hero's level, as D2's item box does and as play counts her blow there (items.ts levelledTotals). D2's numbers by
// hand, from 1.14d's tables:
// - weapons.txt: the base's mindam-maxdam (one-hand) and 2handmindam-2handmaxdam (two-hand);
// - uniqueitems.txt: the unique's dmg% (min-max, its Enhanced Damage) and its per-level property's par, dmg-max/lvl
//   (item_maxdamage_perlevel) or dmg%/lvl (item_maxdamage_percent_perlevel);
// - itemstatcost.txt: item_maxdamage_perlevel is op 4 (par × level >> op param 3, an eighth a level, added to op stat1-3:
//   maxdamage, secondary_maxdamage and item_throw_maxdamage, as +Maximum Damage adds), and item_maxdamage_percent_perlevel
//   op 5 (par × level >> 3 as a percent of the same stats' own value, beside item_maxdamage_percent's op 13 percent).
// D2 shows each line's most rounded down: Hellslayer's two-hand damage is 98 to 278-680 over levels 1-99, and Buriza-Do
// Kyanon's 82 to 412 from its least roll at level 1 to its most at 99.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, gearTotals, levelledTotals, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { ITEM_STATS } from './fixtures.ts';
import { drawFrom } from './random.ts';

const BASED = '(Based on Character Level)';
/** uniqueitems.txt's properties: a per-level one (its par), and dmg% (item_maxdamage_percent and item_mindamage_percent). */
const perLevel = (stat: string, par: number) => ({ stats: [{ stat, func: 17 }], min: 0, max: 0, par });
const enhanced = (min: number, max = min) => ({ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min, max });
/** itemstatcost.txt's description of a per-level stat: descpriority, descfunc, descstrpos, descstr2 and op param 3. */
const perLevelDesc = (priority: number, func: number, pos: string) => ({ priority, func, val: 1, pos, neg: pos, str2: BASED, shift: 3 });

const TABLES: ItemStatData = {
  ...ITEM_STATS,
  // uniqueitems.txt 1.14d: lvl req, the per-level property's par and dmg%'s min-max.
  uniques: {
    ...ITEM_STATS.uniques,
    'Buriza-Do Kyanon': { level: 41, props: [perLevel('item_maxdamage_perlevel', 20), enhanced(150, 200)] },
    'The Grandfather': { level: 81, props: [perLevel('item_maxdamage_perlevel', 20), enhanced(150, 250)] },
    Hellslayer: { level: 66, props: [perLevel('item_maxdamage_percent_perlevel', 24), enhanced(100)] },
    "Messerschmidt's Reaver": { level: 70, props: [perLevel('item_maxdamage_percent_perlevel', 20), enhanced(200)] },
    Eaglehorn: { level: 69, props: [perLevel('item_maxdamage_percent_perlevel', 16), enhanced(200)] },
  },
  stats: {
    ...ITEM_STATS.stats,
    item_maxdamage_perlevel: perLevelDesc(125, 6, 'to Maximum Damage'),
    item_maxdamage_percent_perlevel: perLevelDesc(128, 8, 'Enhanced Maximum Damage'),
  },
};

/** Each unique's base (uniqueitems.txt code), as items.ts UNIQUES has it. */
const BASE: Record<string, string> = {
  'Buriza-Do Kyanon': 'Ballista',
  'The Grandfather': 'Colossus Blade',
  Hellslayer: 'Decapitator',
  "Messerschmidt's Reaver": 'Champion Axe',
  Eaglehorn: 'Crusader Bow',
};

/** The unique rolled at the least (0) or the most (1) of each of its ranges, as roll() takes Math.random. */
function rolled(name: string, base: string, at: 0 | 1): Item {
  drawFrom(() => at ? 0.999999 : 0);
  const item = makeUnique({ name, base }, 25, 99);
  vi.restoreAllMocks();
  return item;
}

/** The box's damage lines a level-`level` hero sees. */
const damageLines = (item: Item, level: number) =>
  describeItem(item, 'barbarian', level)
    .lines.filter((l) => /Hand Damage:/.test(l.text))
    .map((l) => l.text);
/** The line of the damage play strikes with: the two-hand damage where the base has one, as gearTotals takes it. */
const strikingLine = (item: Item, level: number) => {
  const lines = damageLines(item, level);
  return lines.find((l) => l.startsWith('Two-Hand Damage:')) ?? lines.find((l) => l.startsWith('One-Hand Damage:'))!;
};
/** A line's most: "Two-Hand Damage: 98 to 520" is 520. */
const mostOf = (line: string) => Number(line.split(' ').at(-1));

/**
 * The blow play counts at `level` (levelledTotals), its least and most: the weapon's own least raised by its Enhanced
 * Damage, with +Minimum Damage, and the most that puts the blow's average where play has it.
 */
function playBlow(item: Item, level: number) {
  const worn = gearTotals({ weapon: item });
  const t = levelledTotals(worn, level);
  const least = (2 * t.weaponAverage - t.weaponMax!) * (1 + worn.enhancedDamage / 100) + t.minDamage;
  const average = t.weaponAverage * (1 + t.enhancedDamage / 100) + (t.minDamage + t.maxDamage) / 2;
  return { least, most: 2 * average - least };
}

describe("HOR-1307: a unique weapon's damage line at the hero's level", () => {
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => useItemStats(null));

  // [unique, the roll (0 the least, 1 the most), character level, the box's damage lines]
  test.each([
    // Ballista: 2handmindam 33, 2handmaxdam 55. dmg% 150-200, then dmg-max/lvl 20 × level >> 3 on the most.
    ['Buriza-Do Kyanon', 0, 1, ['Two-Hand Damage: 82 to 139']], // 33 × 250% = 82.5; 55 × 250% = 137.5, + 2
    ['Buriza-Do Kyanon', 1, 1, ['Two-Hand Damage: 99 to 167']], // 33 × 300% = 99; 55 × 300% = 165, + 2
    ['Buriza-Do Kyanon', 1, 30, ['Two-Hand Damage: 99 to 240']], // 165 + 75
    ['Buriza-Do Kyanon', 1, 60, ['Two-Hand Damage: 99 to 315']], // 165 + 150
    ['Buriza-Do Kyanon', 1, 99, ['Two-Hand Damage: 99 to 412']], // 165 + 247
    // Colossus Blade: mindam 25, maxdam 65, 2handmindam 58, 2handmaxdam 115. dmg% 150-250; op 4 adds to both lines.
    ['The Grandfather', 1, 60, ['One-Hand Damage: 87 to 377', 'Two-Hand Damage: 203 to 552']], // 227.5 + 150, 402.5 + 150
    // Decapitator: 2handmindam 49, 2handmaxdam 137. dmg% 100, and dmg%/lvl 24 × level >> 3 more percent on the most.
    ['Hellslayer', 1, 1, ['Two-Hand Damage: 98 to 278']], // 137 × (100 + 100 + 3)% = 278.1
    ['Hellslayer', 1, 30, ['Two-Hand Damage: 98 to 397']], // 137 × 290% = 397.3
    ['Hellslayer', 1, 60, ['Two-Hand Damage: 98 to 520']], // 137 × 380% = 520.6
    ['Hellslayer', 1, 99, ['Two-Hand Damage: 98 to 680']], // 137 × 497% = 680.9
    // Champion Axe: 2handmindam 59, 2handmaxdam 94. dmg% 200, dmg%/lvl 20.
    ["Messerschmidt's Reaver", 1, 1, ['Two-Hand Damage: 177 to 283']], // 94 × 302% = 283.9
    ["Messerschmidt's Reaver", 1, 30, ['Two-Hand Damage: 177 to 352']], // 94 × 375% = 352.5
    ["Messerschmidt's Reaver", 1, 60, ['Two-Hand Damage: 177 to 423']], // 94 × 450%
    ["Messerschmidt's Reaver", 1, 99, ['Two-Hand Damage: 177 to 514']], // 94 × 547% = 514.2
    // Crusader Bow: 2handmindam 15, 2handmaxdam 63. dmg% 200, dmg%/lvl 16.
    ['Eaglehorn', 1, 1, ['Two-Hand Damage: 45 to 190']], // 63 × 302% = 190.3
    ['Eaglehorn', 1, 30, ['Two-Hand Damage: 45 to 226']], // 63 × 360% = 226.8
    ['Eaglehorn', 1, 60, ['Two-Hand Damage: 45 to 264']], // 63 × 420% = 264.6
    ['Eaglehorn', 1, 99, ['Two-Hand Damage: 45 to 313']], // 63 × 498% = 313.7
  ] as [string, 0 | 1, number, string[]][])("%s (roll %i) at level %i reads D2's %j", (name, at, level, lines) => {
    expect(damageLines(rolled(name, BASE[name], at), level)).toEqual(lines);
  });

  test("Hellslayer at 60 reads the 98-520.6 play counts, rounded down as D2's box shows it, beside its +180% line", () => {
    const hellslayer = rolled('Hellslayer', 'Decapitator', 1);
    const blow = playBlow(hellslayer, 60);
    expect(blow.least).toBeCloseTo(98, 9);
    expect(blow.most).toBeCloseTo(520.6, 9);
    const box = describeItem(hellslayer, 'barbarian', 60).lines;
    expect(box.find((l) => l.text.startsWith('Two-Hand Damage:'))).toMatchObject({ text: 'Two-Hand Damage: 98 to 520', implicit: false });
    expect(box.some((l) => l.text === `+180% Enhanced Maximum Damage ${BASED}`)).toBe(true);
  });

  test.each(Object.keys(BASE))('%s: the line follows her level, at every level the blow play counts there, rounded down', (name) => {
    for (const at of [0, 1] as const) {
      const item = rolled(name, BASE[name], at);
      const label = strikingLine(item, 1).split(' ').slice(0, 2).join(' ');
      let last = 0;
      for (let level = 1; level <= 99; level++) {
        const { least, most } = playBlow(item, level);
        const line = strikingLine(item, level);
        expect(line, `${name} at ${level}`).toBe(`${label} ${Math.floor(least + 1e-9)} to ${Math.floor(most + 1e-9)}`);
        expect(mostOf(line)).toBeGreaterThanOrEqual(last);
        last = mostOf(line);
      }
      // The most grows with her across D2's levels.
      expect(mostOf(strikingLine(item, 99))).toBeGreaterThan(mostOf(strikingLine(item, 1)));
    }
  });
});

// With the real tables, where the checkout has them: every unique with damage a level, at the least and most of its
// rolls and at levels 1, 30, 60 and 99, reads the blow play counts on the hand play strikes with.
const REAL_TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(REAL_TABLES))('every unique with damage a level, with the real tables (HOR-1307)', () => {
  afterEach(() => useItemStats(null));

  test("its damage line is play's blow at the hero's level", () => {
    const data = JSON.parse(new TextDecoder().decode(readFileSync(REAL_TABLES))) as ItemStatData;
    useItemStats(data);
    const PER_LEVEL = ['item_maxdamage_perlevel', 'item_maxdamage_percent_perlevel'];
    const found = uniqueList().filter((u) => data.uniques[u.name]?.props.some((p) => p.stats.some((s) => PER_LEVEL.includes(s.stat))));
    // D2 1.14d's ten: Maximum Damage a level and Enhanced Maximum Damage a level.
    expect(found.map((u) => u.name)).toEqual(
      expect.arrayContaining([
        'Buriza-Do Kyanon',
        'Headstriker',
        'Blackleach Blade',
        "Athena's Wrath",
        "Schaefer's Hammer",
        'The Grandfather',
        'Windforce',
        'Hellslayer',
        "Messerschmidt's Reaver",
        'Eaglehorn',
      ]),
    );
    for (const u of found) {
      for (const at of [0, 1] as const) {
        const item = rolled(u.name, u.base, at);
        const label = strikingLine(item, 1).split(' ').slice(0, 2).join(' ');
        for (const level of [1, 30, 60, 99]) {
          const { least, most } = playBlow(item, level);
          expect(strikingLine(item, level), `${u.name} at ${level}`).toBe(`${label} ${Math.floor(least + 1e-9)} to ${Math.floor(most + 1e-9)}`);
        }
        expect(mostOf(strikingLine(item, 99)), u.name).toBeGreaterThan(mostOf(strikingLine(item, 1)));
      }
    }
  });
});
