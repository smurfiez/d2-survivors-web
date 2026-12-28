// HOR-235: poison as D2's min and max a frame with a length, the same stats for a magic affix (dmg-pois), a voodoo
// head's automagic (automagic.txt group 305) and a unique's poison (poisonmindam, poisonmaxdam, poisonlength). Each
// reads D2's line, all add up together the D2 way, and each keeps the dose it had: a poison its blows leave since
// HOR-3566 (tests/gearPoison.test.ts), where it was flat damage on every blow.
import { describe, expect, test } from 'vitest';
import { statMods, type ItemStat } from '../src/game/itemStats.ts';
import {
  baseList,
  describeItem,
  gearProperties,
  gearTotals,
  poisonOf,
  readItem,
  rollBase,
  upgradeItem,
  type EquipSlot,
  type Item,
  type Mod,
} from '../src/game/items.ts';
import { seedRandom } from './random.ts';

const item = (baseName: string, mods: Mod[], rarity: Item['rarity'] = 'magic', name = baseName): Item => {
  const { type } = baseList().find((b) => b.name === baseName)!;
  return { id: 'test', base: baseName, type, rarity, name, level: 3, mods };
};
const lines = (i: Item) => describeItem(i).lines.filter((l) => !l.implicit).map((l) => l.text);
const totals = (gear: Partial<Record<EquipSlot, Item>>) => gearTotals(gear);
/** The gear's poison dose's average in points, what its blows' poison deals over its length (HOR-3566). */
const dose = (t: { poisonMinDamage: number; poisonMaxDamage: number }) => (t.poisonMinDamage + t.poisonMaxDamage) / 2;

/** A poison affix's mods: its min with the length, its max (dmg-pois's mod1min = mod1max). */
const pois = (value: number, length: number): Mod[] => [
  { stat: 'poisonMinDamage', value, length },
  { stat: 'poisonMaxDamage', value },
];
/** D2 poison stats, as a unique or an automagic row has them. */
const poisonStats = (min: number, max: number, length: number): ItemStat[] => [
  { stat: 'poisonmindam', value: min },
  { stat: 'poisonmaxdam', value: max },
  { stat: 'poisonlength', value: length },
];
/**
 * The dose poison had before HOR-235, the yardstick: a unique's or a head's poisonmindam and poisonmaxdam each made half
 * its dose flat damage, (min + max) × length ÷ 512; an affix's one value its whole dose, value × length ÷ 256.
 */
const oldFlat = (min: number, max: number, length: number) => ((min * length) / 256) / 2 + ((max * length) / 256) / 2;

// automagic.txt group 305 (mod1min pois-min, mod2min pois-max, mod3min pois-len), and the hover line each reads now.
const HEAD_ROWS: [level: number, min: number, max: number, length: number, line: string][] = [
  [1, 8, 24, 75, 'Adds 2-7 Poison Damage over 3 Seconds'],
  [15, 16, 48, 75, 'Adds 5-14 Poison Damage over 3 Seconds'],
  [25, 32, 72, 100, 'Adds 13-28 Poison Damage over 4 Seconds'],
  [33, 64, 128, 100, 'Adds 25-50 Poison Damage over 4 Seconds'],
];

describe("a voodoo head's automagic poison", () => {
  test("is D2's min and max with its length, flagged auto, and reads D2's line, not +N Average Damage", () => {
    const seen = new Map<string, Mod[]>();
    for (let seed = 1; seed <= 200; seed++) {
      seedRandom(seed);
      const head = rollBase('Preserved Head', 'normal', 30, 40, 'necromancer');
      seen.set(lines(head).join('|'), head.mods.filter((m) => m.auto));
    }
    expect([...seen.keys()].sort()).toEqual(HEAD_ROWS.map((row) => row[4]).sort());
    for (const [, min, max, length, line] of HEAD_ROWS) {
      expect(seen.get(line)).toEqual([
        { stat: 'poisonMinDamage', value: min, length, auto: true },
        { stat: 'poisonMaxDamage', value: max, auto: true },
      ]);
    }
    // Only the rows its item level reaches: the first at 1-14.
    seedRandom(3);
    for (let n = 0; n < 50; n++) expect(lines(rollBase('Zombie Head', 'normal', 30, 14, 'necromancer'))).toEqual([HEAD_ROWS[0][4]]);
  });

  test('keeps the dose it was saved as, a poison now and no flat damage or Attack Damage (HOR-3566)', () => {
    for (const [, min, max, length] of HEAD_ROWS) {
      const now = item('Preserved Head', statMods(poisonStats(min, max, length)).map((m) => ({ ...m, auto: true })), 'normal');
      expect(dose(totals({ shield: now }))).toBeCloseTo(oldFlat(min, max, length), 10);
      expect(totals({ shield: now }).flatDamage).toBe(0);
      const sword = item('Short Sword', []);
      expect(totals({ shield: now, weapon: sword }).attackDamage).toBeCloseTo(totals({ weapon: sword }).attackDamage, 10);
    }
  });
});

describe("a unique's poison", () => {
  // uniqueitems.txt: The Fetid Sprinkler dmg-pois 409/409 par 100; Hellplague pois-min 48, pois-max 96, pois-len 150;
  // Rakescar pois-min 128, pois-max 128, pois-len 75.
  const UNIQUES: [name: string, base: string, min: number, max: number, length: number, screen: string][] = [
    ['The Fetid Sprinkler', 'Holy Water Sprinkler', 409, 409, 100, '+160 over 4 seconds'],
    ['Hellplague', 'Long Sword', 48, 96, 150, '28-56 over 6 seconds'],
    ['Rakescar', 'War Axe', 128, 128, 75, '+38 over 3 seconds'],
  ];

  test('lands on the same stats as an affix, with the dose it had', () => {
    for (const [name, base, min, max, length, screen] of UNIQUES) {
      const mods = statMods(poisonStats(min, max, length));
      expect(mods, name).toEqual([
        { stat: 'poisonMinDamage', value: min, length },
        { stat: 'poisonMaxDamage', value: max },
      ]);
      const t = totals({ weapon: item(base, mods, 'unique', name) });
      expect(dose(t), name).toBeCloseTo(oldFlat(min, max, length), 10);
      expect(gearProperties(t, 1), name).toEqual([{ label: 'Poison Damage', value: screen }]);
    }
  });

  test('a saved unique works its poison out again from its stats, whatever mods it was saved with', () => {
    const stats = [...poisonStats(48, 96, 150), { stat: 'item_maxdamage_percent', value: 100 }];
    const saved = { ...item('Long Sword', [{ stat: 'flatDamage', value: 21.09375 }, { stat: 'flatDamage', value: 42.1875 }], 'unique', 'Hellplague'), stats };
    const back = readItem(JSON.parse(JSON.stringify(saved)))!;
    expect(back.mods.filter((m) => m.stat.startsWith('poison'))).toEqual([
      { stat: 'poisonMinDamage', value: 48, length: 150 },
      { stat: 'poisonMaxDamage', value: 96 },
    ]);
    expect(dose(totals({ weapon: back }))).toBeCloseTo(oldFlat(48, 96, 150), 10);
  });
});

describe('an affix, and poison added up', () => {
  test("an affix reads as it did, with its dose; its max is mod1max as it is", () => {
    const sword = item('Short Sword', pois(54, 100));
    expect(lines(sword)).toEqual(['+21 Poison Damage over 4 Seconds']);
    expect(dose(totals({ weapon: sword }))).toBeCloseTo((54 * 100) / 256, 10);
    seedRandom(4);
    const rolled = Array.from({ length: 3000 }, () => rollBase('Short Sword', 'magic', 30, 60, 'necromancer'));
    let poisoned = 0;
    for (const i of rolled) {
      i.mods.forEach((m, at) => {
        if (m.stat !== 'poisonMinDamage') return;
        poisoned++;
        expect(i.mods[at + 1], i.name).toEqual({ stat: 'poisonMaxDamage', value: m.value });
      });
      expect(i.mods.filter((m) => m.length !== undefined).every((m) => m.stat === 'poisonMinDamage' && m.length! > 0), i.name).toBe(true);
    }
    expect(poisoned).toBeGreaterThan(100);
  });

  test('poisons of the same length add up to what they did apart', () => {
    // A head's first row and Envenomed (41 over 75 frames): both 75.
    const head = item('Preserved Head', statMods(poisonStats(8, 24, 75)), 'normal');
    const sword = item('Short Sword', pois(41, 75), 'magic', 'Envenomed Short Sword');
    const both = totals({ shield: head, weapon: sword });
    expect(dose(both)).toBeCloseTo(oldFlat(8, 24, 75) + (41 * 75) / 256, 10);
    expect(gearProperties(both, 1)).toEqual([{ label: 'Poison Damage', value: '14-19 over 3 seconds' }]);
  });

  test("of different lengths, D2's way: the rates add and poison_count averages the lengths", () => {
    // Hellplague (48-96 over 150 frames) and a head's first row (8-24 over 75): 56-120 a frame over 112.5 frames.
    const unique = item('Long Sword', statMods(poisonStats(48, 96, 150)), 'unique', 'Hellplague');
    const head = item('Preserved Head', statMods(poisonStats(8, 24, 75)), 'normal');
    const gear = { weapon: unique, shield: head };
    const both = poisonOf([...unique.mods, ...head.mods]);
    expect(both).toEqual({ min: (56 * 112.5) / 256, max: (120 * 112.5) / 256, frames: 112.5 });
    const t = totals(gear);
    expect(dose(t)).toBeCloseTo(((56 + 120) / 2) * (112.5 / 256), 10);
    expect(gearProperties(t, 1)).toEqual([{ label: 'Poison Damage', value: '25-53 over 5 seconds' }]);
    // A prefix and a suffix on one item read as one line, the same way: Septic (31/50) and of Venom (54/100).
    expect(lines(item('Short Sword', [...pois(31, 50), ...pois(54, 100)], 'magic', 'Septic Short Sword of Venom'))).toEqual(['+25 Poison Damage over 3 Seconds']);
  });

  test("the item box's line takes the average in whole frames and its seconds rounded down, as D2's (HOR-2828)", () => {
    // Envenomed (75 frames) and of Venom (100): 87 frames, 3 seconds, where rounding 87.5 read 4.
    expect(lines(item('Short Sword', [...pois(41, 75), ...pois(54, 100)], 'magic', 'Envenomed Short Sword of Venom'))).toEqual(['+32 Poison Damage over 3 Seconds']);
    // Septic (50) and of Blight (75): 62 frames, 2 seconds.
    expect(lines(item('Short Sword', [...pois(31, 50), ...pois(40, 75)], 'magic', 'Septic Short Sword of Blight'))).toEqual(['+17 Poison Damage over 2 Seconds']);
    // What it deals is still the average's: 87.5 frames.
    expect(poisonOf([...pois(41, 75), ...pois(54, 100)])!.frames).toBe(87.5);
  });

  test("the character screen lists the gear's poison only when it has some", () => {
    expect(gearProperties(totals({ weapon: item('Short Sword', pois(54, 100)) }), 1)).toEqual([{ label: 'Poison Damage', value: '+21 over 4 seconds' }]);
    expect(gearProperties(totals({ weapon: item('Short Sword', []) }), 1)).toEqual([]);
  });
});

describe('saves', () => {
  const saved = (baseName: string, mods: unknown[], rarity = 'magic') => {
    const { type } = baseList().find((b) => b.name === baseName)!;
    return { id: 'x', base: baseName, type, rarity, name: baseName, level: 3, mods };
  };

  test('a head and a poison weapon of now come back as they were', () => {
    seedRandom(8);
    for (let n = 0; n < 200; n++) {
      for (const i of [rollBase('Fetish Trophy', 'magic', 30, 60, 'necromancer'), rollBase('Short Sword', 'rare', 30, 60, 'necromancer')]) {
        expect(readItem(JSON.parse(JSON.stringify(i))), i.name).toEqual(i);
        expect(upgradeItem(i)).toBe(false);
      }
    }
  });

  test("a head saved before HOR-235, its poison as two auto flatDamage mods, takes its row's poison mods", () => {
    for (const [, min, max, length, line] of HEAD_ROWS) {
      const old = [
        { stat: 'damageReduction', value: 2, implicit: true },
        { stat: 'flatDamage', value: (min * length) / 256 / 2, auto: true },
        { stat: 'flatDamage', value: (max * length) / 256 / 2, auto: true },
        { stat: 'life', value: 12 },
      ];
      const before = totals({ shield: item('Preserved Head', old as Mod[]) });
      const back = readItem(JSON.parse(JSON.stringify(saved('Preserved Head', old))))!;
      expect(back.mods).toEqual([
        { stat: 'damageReduction', value: 2, implicit: true },
        { stat: 'poisonMinDamage', value: min, length, auto: true },
        { stat: 'poisonMaxDamage', value: max, auto: true },
        { stat: 'life', value: 12 },
      ]);
      expect(lines(back)).toContain(line);
      // Its flat damage then is its poison's dose now.
      expect(dose(totals({ shield: back }))).toBeCloseTo(before.flatDamage, 10);
      // And the same from the browser's own save (meta.ts loadSave), which only upgrades: then no more.
      const local = item('Preserved Head', old as Mod[]);
      expect(upgradeItem(local)).toBe(true);
      expect(local.mods).toEqual(back.mods);
      expect(upgradeItem(local)).toBe(false);
    }
  });

  test('flat damage that is no row of a head, or not on a head, stays as it was', () => {
    const odd = [
      { stat: 'flatDamage', value: 1.5, auto: true },
      { stat: 'flatDamage', value: 3.515625, auto: true },
    ];
    expect(readItem(saved('Preserved Head', odd))?.mods).toEqual(odd);
    const notHead = [
      { stat: 'flatDamage', value: 1.171875, auto: true },
      { stat: 'flatDamage', value: 3.515625, auto: true },
    ];
    expect(readItem(saved('Buckler', notHead))?.mods).toEqual(notHead);
  });

  test("HOR-230's single poisonDamage mods become the pair, a prefix's and a suffix's each", () => {
    const old = [
      { stat: 'poisonDamage', value: 31, length: 50 },
      { stat: 'poisonDamage', value: 54, length: 100 },
    ];
    const back = readItem(saved('Short Sword', old, 'rare'))!;
    expect(back.mods).toEqual([...pois(31, 50), ...pois(54, 100)]);
    expect(lines(back)).toEqual(['+25 Poison Damage over 3 Seconds']);
    // What HOR-230 made of them: the rates' sum over the average length.
    expect(dose(totals({ weapon: back }))).toBeCloseTo((85 * 75) / 256, 10);
    const local = item('Short Sword', old as unknown as Mod[]);
    expect(upgradeItem(local)).toBe(true);
    expect(local.mods).toEqual(back.mods);
    // Any rarity's: a unique without stats keeps the mods it was saved with, which come in the same way.
    expect(readItem(saved('Short Sword', old, 'unique'))?.mods).toEqual(back.mods);
  });

  test('a length on the min and only there, a max beside each min, and no poison below nothing', () => {
    expect(readItem(saved('Short Sword', pois(31, 50)))?.mods).toEqual(pois(31, 50));
    for (const bad of [
      [{ stat: 'poisonMinDamage', value: 31 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 50 }, { stat: 'poisonMaxDamage', value: 31, length: 50 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 512 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 0 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 12.5 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonMinDamage', value: -31, length: 50 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 50 }, { stat: 'poisonMaxDamage', value: -31 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 50 }, { stat: 'poisonMaxDamage', value: 5000 }],
      [{ stat: 'poisonMinDamage', value: 31, length: 50 }],
      [{ stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonDamage', value: 31, length: 50 }, { stat: 'poisonMaxDamage', value: 31 }],
      [{ stat: 'poisonDamage', value: 31, length: '50' }],
      [{ stat: 'poisonDamage', value: 31 }],
    ]) {
      expect(readItem(saved('Short Sword', bad)), JSON.stringify(bad)).toBeNull();
    }
  });
});
