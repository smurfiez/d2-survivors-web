// HOR-227: D2's weapon affixes (magicprefix.txt, magicsuffix.txt) on their D2 levels, frequencies and rare columns, in
// D2's words, and what they do here. HOR-230: the same groups' rows for rings, amulets, gloves, circlets, belts, boots
// and shields, and the poison and Attack Rating affixes.
import { describe, expect, test } from 'vitest';
import { statMods } from '../src/game/itemStats.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import {
  affixLevel,
  affixWeights,
  applyGear,
  baseList,
  describeItem,
  gearProperties,
  gearTotals,
  itemAffixes,
  readItem,
  rollBase,
  type Item,
  type Mod,
} from '../src/game/items.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { seedRandom } from './random.ts';

const base = (name: string) => baseList().find((b) => b.name === name)!;
const item = (baseName: string, mods: Mod[], rarity: Item['rarity'] = 'magic'): Item => {
  const { type } = base(baseName);
  return { id: 'test', base: baseName, type, rarity, name: baseName, level: 0, mods };
};

/** `count` magic (or rare) rolls of `baseName` at minute `minute` and item level `ilvl`, for the Barbarian: one seed's. */
function rolls(baseName: string, minute: number, ilvl: number, count = 400, rarity: 'magic' | 'rare' = 'magic') {
  seedRandom(ilvl * 1000 + minute);
  return Array.from({ length: count }, () => rollBase(baseName, rarity, minute, ilvl, 'barbarian'));
}
const affixNames = (items: Item[]) => new Set(items.flatMap((i) => itemAffixes(i)));
/**
 * The items without HOR-313's light affixes: of Light and of Radiance (magicsuffix.txt group 25) add Attack Rating beside
 * their Light Radius on armour, jewellery, staves, wands and sceptres, which are not the weapon rows these look at.
 */
const unlit = (items: Item[]) => items.filter((i) => !i.mods.some((m) => m.stat === 'lightRadius'));

describe("D2's affix level", () => {
  // The item level (at least the base's qlvl), less half the qlvl, or twice it less 99 near the top; plus a staff's,
  // wand's, orb's or circlet's magic lvl (weapons.txt, armor.txt).
  test('from the item level and the base', () => {
    expect(affixLevel(base('Short Sword'), 20)).toBe(20); // qlvl 1
    expect(affixLevel(base('Berserker Axe'), 85)).toBe(71); // qlvl 85: 2·85 − 99
    expect(affixLevel(base('Phase Blade'), 30)).toBe(47); // qlvl 73: an item level of at least 73, then 2·73 − 99
    expect(affixLevel(base('Long War Bow'), 30)).toBe(16); // qlvl 31: 31 − 15
    expect(affixLevel(base('Circlet'), 10)).toBe(27); // qlvl 24, magic lvl 3
    expect(affixLevel(base('Diadem'), 85)).toBe(99); // qlvl 85, magic lvl 18: at most 99
    expect(affixLevel(base('Eagle Orb'), 40)).toBe(41); // magic lvl 1
  });

  test('an affix rolls once the affix level reaches its level, and a maxlevel row no longer past it', () => {
    // of Shock: dmg-ltng 1-3 at levels 1 to 3 (maxlevel 3), then ltng-max 6-8 from level 4.
    const early = rolls('Short Sword', 0, 2).filter((i) => i.name.endsWith(' of Shock'));
    const late = rolls('Short Sword', 30, 40).filter((i) => i.name.endsWith(' of Shock'));
    expect(early.length).toBeGreaterThan(0);
    expect(late.length).toBeGreaterThan(0);
    for (const i of early) expect(i.mods.find((m) => m.stat === 'lightningMaxDamage')?.value).toBe(3);
    for (const i of late) expect(i.mods.find((m) => m.stat === 'lightningMaxDamage')?.value).toBeGreaterThanOrEqual(6);
    // Nothing past its level: no Ember (25) nor of the Leech (6) on a Short Sword at item level 2.
    expect([...affixNames(rolls('Short Sword', 0, 2))].filter((name) => ['Ember', 'of the Leech', 'Vicious'].includes(name))).toEqual([]);
  });

  test("a blank rare column is a magic item's only: no Cruel below 56, of Butchery or of Evisceration on a rare", () => {
    const magic = rolls('Berserker Axe', 30, 85, 1500);
    const rares = [...rolls('Berserker Axe', 30, 85, 1500, 'rare'), ...rolls('Great Sword', 30, 66, 1000, 'rare')];
    expect(affixNames(magic)).toContain('of Evisceration');
    expect(affixNames(magic)).toContain('Cruel');
    expect(affixNames(rares)).not.toContain('of Butchery');
    expect(affixNames(rares)).not.toContain('of Evisceration');
    for (const r of rares) for (const mod of r.mods) if (mod.stat === 'maxDamage') expect(mod.value).toBeLessThanOrEqual(20);
    // A Great Sword at item level 66 has an affix level of 55: the rare's Cruel (56) not yet.
    for (const r of rares.filter((r) => r.base === 'Great Sword')) for (const mod of r.mods) if (mod.stat === 'enhancedDamage') expect(mod.value).toBeLessThanOrEqual(200);
  });

  test("tiers come by D2's frequency: Jagged and Deadly (9 each) more often than Ferocious and Cruel (6, 5 and 1)", () => {
    const names = rolls('Berserker Axe', 30, 85, 8000).map((i) => i.name);
    const count = (...prefixes: string[]) => names.filter((n) => prefixes.some((p) => n.startsWith(`${p} `))).length;
    // 18 to 12 by frequency; the game's own tiers would make it the other way round (the strongest three).
    expect(count('Jagged', 'Deadly') / count('Ferocious', 'Cruel')).toBeGreaterThan(1.25);
    expect(count('Jagged', 'Deadly') / count('Ferocious', 'Cruel')).toBeLessThan(1.8);
  });
});

describe('a magic bow, axe and sword roll a varied, D2-recognisable set', () => {
  const D2_PREFIXES = ['Jagged', 'Deadly', 'Vicious', 'Brutal', 'Massive', 'Savage', 'Merciless', 'Ferocious', 'Cruel', 'Snowflake', 'Ember', 'Static', 'Shivering', 'Smoldering', 'Glowing'];
  const D2_SUFFIXES = [
    'of the Leech',
    'of the Bat',
    'of Readiness',
    'of Alacrity',
    'of Craftsmanship',
    'of Quality',
    'of Maiming',
    'of Slaying',
    'of Worth',
    'of Measure',
    'of Frost',
    'of Flame',
    'of Shock',
    'of Fire',
    'of Lightning',
    'of the Icicle',
  ];

  for (const [name, ilvl] of [
    ['Long Bow', 22],
    ['Long War Bow', 43],
    ['Double Axe', 22],
    ['Berserker Axe', 85],
    ['Broad Sword', 22],
    ['Phase Blade', 80],
  ] as const) {
    test(`${name} at item level ${ilvl}`, () => {
      const items = rolls(name, 30, ilvl);
      const names = affixNames(items);
      const prefixes = D2_PREFIXES.filter((p) => names.has(p));
      const suffixes = D2_SUFFIXES.filter((s) => names.has(s));
      expect(prefixes.length, [...names].join(', ')).toBeGreaterThanOrEqual(4);
      expect(suffixes.length, [...names].join(', ')).toBeGreaterThanOrEqual(6);
      // "of Regeneration" is one suffix among many now, not the only one.
      const regeneration = items.filter((i) => i.name.endsWith(' of Regeneration')).length;
      expect(regeneration / items.length).toBeLessThan(0.15);
      // Leech, added damage, attack speed and an element each come.
      const stats = new Set(items.flatMap((i) => i.mods.map((m) => m.stat)));
      for (const stat of ['lifeLeech', 'manaLeech', 'enhancedDamage', 'minDamage', 'maxDamage', 'attackSpeed'] as const) expect(stats, stat).toContain(stat);
      expect(['fireMinDamage', 'coldMinDamage', 'lightningMinDamage'].some((s) => stats.has(s as Mod['stat']))).toBe(true);
    });
  }

  test('melee-only rows stay off bows: no of the Locust, of Swiftness or of Winter', () => {
    const names = affixNames([...rolls('Long War Bow', 30, 85, 1500), ...rolls('Long War Bow', 30, 85, 1500, 'rare')]);
    for (const melee of ['of the Locust', 'of the Lamprey', 'of the Wraith', 'of the Vampire', 'of Swiftness', 'of Quickness', 'of Winter', 'of Incineration', 'of Storms']) {
      expect(names).not.toContain(melee);
    }
    expect(affixNames(rolls('Berserker Axe', 30, 85, 1500))).toContain('of the Locust');
  });

  test('armour rolls only its own D2 rows of these, nor a caster weapon Enhanced Damage', () => {
    const weaponStats = [
      ...['enhancedDamage', 'minDamage', 'maxDamage', 'lifeLeech', 'manaLeech', 'attackSpeed', 'attackRatingPoints', 'poisonMinDamage', 'poisonMaxDamage'],
      ...['fireMinDamage', 'fireMaxDamage', 'coldMinDamage', 'coldMaxDamage', 'lightningMinDamage', 'lightningMaxDamage'],
    ];
    // HOR-230's rows: of Maiming on shields (magicsuffix.txt group 14, shld); gloves' of the Leech and of the Bat (27,
    // 28), of Readiness and of Alacrity (7), of Flame (12) and Bronze (magicprefix.txt 110); boots' of Shock (13);
    // belts' of Frost (10). None on body armour.
    const own: Record<string, string[]> = {
      'Chain Mail': [],
      'Large Shield': ['maxDamage'],
      'Heavy Gloves': ['lifeLeech', 'manaLeech', 'attackSpeed', 'fireMinDamage', 'fireMaxDamage', 'attackRatingPoints'],
      'Heavy Boots': ['lightningMinDamage', 'lightningMaxDamage'],
      'Heavy Belt': ['coldMinDamage', 'coldMaxDamage'],
    };
    for (const [name, allowed] of Object.entries(own)) {
      const items = unlit([...rolls(name, 30, 85, 600), ...rolls(name, 30, 70, 600, 'rare')]);
      const stats = new Set(items.flatMap((i) => i.mods.filter((m) => weaponStats.includes(m.stat)).map((m) => m.stat)));
      expect([...stats].sort(), name).toEqual([...allowed].sort());
    }
    for (const name of ['Eagle Orb', 'Grim Wand', 'War Staff']) {
      for (const i of rolls(name, 30, 85, 300)) expect(i.mods.map((m) => m.stat), i.name).not.toContain('enhancedDamage');
    }
  });

  test('a fire prefix and a fire suffix are two D2 groups, and can go together', () => {
    const both = rolls('Berserker Axe', 30, 85, 15000).filter((i) => i.mods.filter((m) => m.stat === 'fireMinDamage').length === 2);
    expect(both.length).toBeGreaterThan(0);
    for (const i of both) expect(i.name).toMatch(/^(Ember|Smoldering|Smoking|Flaming) Berserker Axe of (Flame|Fire|Burning|Incineration)$/);
  });
});

describe("the hover box, in D2's words", () => {
  test('each property on its line, by descpriority', () => {
    const sword = item('Broad Sword', [
      { stat: 'lifeLeech', value: 5 },
      { stat: 'manaLeech', value: 4 },
      { stat: 'enhancedDamage', value: 15 },
      { stat: 'maxDamage', value: 3 },
      { stat: 'minDamage', value: 2 },
      { stat: 'attackSpeed', value: 20 },
      { stat: 'coldMinDamage', value: 3 },
      { stat: 'coldMaxDamage', value: 3 },
      { stat: 'fireMinDamage', value: 1 },
      { stat: 'fireMaxDamage', value: 5 },
    ]);
    // Its damage line first, raised by Enhanced Damage, +min and +max in blue (HOR-2476).
    expect(describeItem(sword).lines.filter((l) => !l.implicit).map((l) => l.text)).toEqual([
      'One-Hand Damage: 10 to 19',
      '+20% Increased Attack Speed',
      '+15% Enhanced Damage',
      '+2 to Minimum Damage',
      '+3 to Maximum Damage',
      'Adds 1-5 Fire Damage',
      '+3 Cold Damage',
      '4% Mana Stolen Per Hit',
      '5% Life Stolen Per Hit',
    ]);
  });

  test("a rare's fire prefix and suffix add up to one line, as D2's do", () => {
    const axe = item(
      'Double Axe',
      [
        { stat: 'fireMinDamage', value: 16 },
        { stat: 'fireMaxDamage', value: 40 },
        { stat: 'fireMinDamage', value: 2 },
        { stat: 'fireMaxDamage', value: 9 },
      ],
      'rare',
    );
    expect(describeItem(axe).lines.filter((l) => !l.implicit).map((l) => l.text)).toEqual(['Adds 18-49 Fire Damage']);
  });
});

describe('what they do here: what the same D2 stat on a unique does', () => {
  // Uniques' D2 stats (itemStats.ts) come as the same stats, and gearTotals turns both into the game's.
  const unique = (stat: string, value: number) => statMods([{ stat, value }]);

  test('a unique and a magic item with the same property are worth the same', () => {
    for (const [d2, stat, value] of [
      ['item_maxdamage_percent', 'enhancedDamage', 50],
      ['item_fasterattackrate', 'attackSpeed', 20],
      ['manadrainmindam', 'manaLeech', 5],
      ['lifedrainmindam', 'lifeLeech', 5],
      ['maxdamage', 'maxDamage', 7],
      ['firemaxdam', 'fireMaxDamage', 12],
    ] as const) {
      expect(unique(d2, value)).toEqual([{ stat, value }]);
      expect(gearTotals({ ring1: item('Ring', unique(d2, value)) })).toEqual(gearTotals({ ring1: item('Ring', [{ stat, value }]) }));
    }
  });

  test("Enhanced Damage is 0.4× Attack Damage; Increased Attack Speed half, Mana Stolen all of it, Faster Cast Rate", () => {
    const t = gearTotals({ ring1: item('Ring', [{ stat: 'enhancedDamage', value: 50 }, { stat: 'attackSpeed', value: 20 }, { stat: 'manaLeech', value: 5 }]) });
    expect(t.attackDamage).toBeCloseTo(20);
    expect(t.fcr).toBeCloseTo(15);
  });

  test("added damage adds its average to the weapon's, as flat damage", () => {
    const flat = (mods: Mod[]) => gearTotals({ weapon: item('Broad Sword', mods) }).flatDamage;
    expect(flat([{ stat: 'fireMinDamage', value: 2 }, { stat: 'fireMaxDamage', value: 6 }])).toBe(4);
    expect(flat([{ stat: 'minDamage', value: 3 }, { stat: 'maxDamage', value: 7 }])).toBe(5);
    expect(flat([{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 99 }])).toBe(50);
    // And so Attack Damage, through the weapon's square root: more from it than without.
    const plain = gearTotals({ weapon: item('Broad Sword', [{ stat: 'attackDamage', value: 0, implicit: true }]) });
    const added = gearTotals({ weapon: item('Broad Sword', [{ stat: 'attackDamage', value: 0, implicit: true }, { stat: 'coldMinDamage', value: 4 }, { stat: 'coldMaxDamage', value: 8 }]) });
    expect(added.attackDamage).toBeGreaterThan(plain.attackDamage);
  });

  test('worn, they raise Attack Damage, the cast rate and Life Stolen', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const before = { weaponDamage: p.weaponDamage, castSpeed: p.castSpeed, leech: strikeStats(p).lifeLeech };
    const t = gearTotals({ weapon: item('Broad Sword', [{ stat: 'enhancedDamage', value: 50 }, { stat: 'attackSpeed', value: 20 }, { stat: 'lifeLeech', value: 6 }]) });
    applyGear(p, t, 1);
    expect(p.weaponDamage / before.weaponDamage).toBeCloseTo(1.2);
    // 20% IAS is 10% FCR (items.ts gearTotals), through the cast rate curve (fcr.ts, HOR-746, HOR-1272).
    expect(before.castSpeed / p.castSpeed).toBeCloseTo((100 + (160 * 10) / 130) / 100);
    expect(strikeStats(p).lifeLeech - before.leech).toBeCloseTo(0.06);
    applyGear(p, t, -1);
    expect(p.weaponDamage).toBeCloseTo(before.weaponDamage);
    expect(p.castSpeed).toBeCloseTo(before.castSpeed);
    expect(strikeStats(p).lifeLeech).toBeCloseTo(before.leech);
  });
});

describe("the character screen's sums", () => {
  test("the gear's weapon properties added up, only those it has", () => {
    const t = gearTotals({
      weapon: item('Broad Sword', [{ stat: 'enhancedDamage', value: 30 }, { stat: 'lifeLeech', value: 5 }, { stat: 'fireMinDamage', value: 1 }, { stat: 'fireMaxDamage', value: 4 }]),
      ring1: item('Ring', [{ stat: 'lifeLeech', value: 3 }, { stat: 'maxDamage', value: 1 }]),
      // Highlord's Wrath's: Deadly Strike per level, 3/8 a level.
      amulet: item('Amulet', [{ stat: 'deadlyPerLevel', value: 3 }, { stat: 'crushingBlow', value: 10 }], 'unique'),
    });
    expect(gearProperties(t, 24)).toEqual([
      { label: 'Enhanced Damage', value: '+30%' },
      { label: 'Maximum Damage', value: '+1' },
      { label: 'Fire Damage', value: '1-4' },
      { label: 'Life Stolen Per Hit', value: '8%' },
      { label: 'Crushing Blow', value: '10%' },
      { label: 'Deadly Strike', value: '9%' },
    ]);
    expect(gearProperties(gearTotals({}), 24)).toEqual([]);
  });
});

/** The values `stat` came with across `items`, each once, lowest first; and the lowest and highest. */
const values = (items: Item[], stat: Mod['stat']) => [...new Set(items.flatMap((i) => i.mods.filter((m) => m.stat === stat).map((m) => m.value)))].sort((a, b) => a - b);
const range = (items: Item[], stat: Mod['stat']) => {
  const v = values(items, stat);
  return [v[0], v[v.length - 1]];
};
/** Each poison mod as "a frame's poison/its length", its max alike (dmg-pois's mod1min = mod1max). */
const poisons = (items: Item[]) =>
  new Set(
    items.flatMap((i) =>
      i.mods.flatMap((m, at) => {
        if (m.stat !== 'poisonMinDamage') return [];
        // Its max's mod right after it.
        const max = i.mods[at + 1];
        return [max?.stat === 'poisonMaxDamage' && max.value === m.value && !max.length ? `${m.value}/${m.length}` : `unpaired ${m.value}`];
      }),
    ),
  );
/** A poison affix's mods: a frame's poison as its min, with the length, and its max (HOR-235). */
const pois = (value: number, length: number, flags: Partial<Mod> = {}): Mod[] => [
  { stat: 'poisonMinDamage', value, length, ...flags },
  { stat: 'poisonMaxDamage', value, ...flags },
];

describe("HOR-230: the same groups' rows on rings, amulets, gloves and circlets", () => {
  test("a ring rolls D2's ring rows, with the ring's own numbers", () => {
    const rings = rolls('Ring', 30, 99, 4000);
    const names = affixNames(rings);
    // magicsuffix.txt groups 27, 28, 14, 15, 12, 13, 16 and magicprefix.txt group 110.
    for (const name of [
      ...['of the Leech', 'of the Locust', 'of the Lamprey', 'of the Bat', 'of the Wraith', 'of the Vampire', 'of Craftsmanship', 'of Maiming'],
      ...['of Worth', 'of Measure', 'of Excellence', 'of Performance', 'of Flame', 'of Shock', 'of Blight', 'Bronze', 'Iron', 'Platinum'],
    ]) {
      expect(names, name).toContain(name);
    }
    // lifesteal 3-4, 5-6, 7-8 (ring,circ); manasteal 2-3, 4-5, 6 (ring); dmg-min 2-3 to 10-13; dmg-max 1 or 3-4.
    expect(range(rings, 'lifeLeech')).toEqual([3, 8]);
    expect(range(rings, 'manaLeech')).toEqual([2, 6]);
    expect(range(rings, 'minDamage')).toEqual([2, 13]);
    expect(values(rings, 'maxDamage')).toEqual([1, 3, 4]);
    // of Flame fire-max 2-6, of Shock ltng-max 11-23.
    expect(values(rings, 'fireMaxDamage').every((v) => v >= 2 && v <= 6)).toBe(true);
    expect(values(rings, 'lightningMaxDamage').every((v) => v >= 11 && v <= 23)).toBe(true);
    // att 10-20 (Bronze) to 101-120 (Platinum): no Meteoric, Strange or Weird on a ring.
    expect(range(rings, 'attackRatingPoints')).toEqual([10, 120]);
    // dmg-pois 171 over 75 frames: the jewellery's of Blight.
    expect(poisons(rings)).toEqual(new Set(['171/75']));
    // Not a weapon's: no Enhanced Damage, no attack speed, no cold.
    expect(values(rings, 'enhancedDamage')).toEqual([]);
    expect(values(rings, 'attackSpeed')).toEqual([]);
    expect(values(rings, 'coldMinDamage')).toEqual([]);
  });

  test("an amulet rolls the amulet's, a pair of gloves the gloves'", () => {
    const amulets = rolls('Amulet', 30, 99, 4000);
    // lifesteal 2-3, 4-5, 6 (amul); manasteal 3-4, 5-6, 7-8 (amul,circ); Bronze only of group 110; all three elements.
    expect(range(amulets, 'lifeLeech')).toEqual([2, 6]);
    expect(range(amulets, 'manaLeech')).toEqual([3, 8]);
    expect(range(unlit(amulets), 'attackRatingPoints')).toEqual([10, 20]);
    for (const stat of ['coldMaxDamage', 'fireMaxDamage', 'lightningMaxDamage', 'poisonMinDamage', 'minDamage', 'maxDamage'] as const) {
      expect(values(amulets, stat).length, stat).toBeGreaterThan(0);
    }
    const gloves = rolls('Chain Gloves', 30, 70, 3000);
    const names = affixNames(gloves);
    for (const name of ['of Readiness', 'of Alacrity', 'of the Leech', 'of the Bat', 'of Flame', 'Bronze']) expect(names, name).toContain(name);
    // swing1 10, swing2 20; lifesteal 3; manasteal 3; Bronze 10-20.
    expect(values(gloves, 'attackSpeed')).toEqual([10, 20]);
    expect(values(gloves, 'lifeLeech')).toEqual([3]);
    expect(values(gloves, 'manaLeech')).toEqual([3]);
    expect(range(unlit(gloves), 'attackRatingPoints')).toEqual([10, 20]);
    for (const stat of ['minDamage', 'maxDamage', 'poisonMinDamage', 'coldMinDamage'] as const) expect(values(gloves, stat), stat).toEqual([]);
  });

  test("a circlet rolls the circlets' +max damage rows and the weapons' that allow circ", () => {
    // A Diadem at item level 85 has affix level 99: past every maxlevel, so of Craftsmanship 4-5, of Quality 7-8, of
    // Maiming 11-12 (magicsuffix.txt group 14, circ). 24,000 of them: an Attack Rating of exactly 10 is a handful in that
    // many, and 8,000 found none on most seeds once the game drew from its own generator (HOR-1647).
    const diadems = rolls('Diadem', 30, 85, 24000);
    expect(values(diadems, 'maxDamage')).toEqual([4, 5, 7, 8, 11, 12]);
    expect(range(diadems, 'minDamage')).toEqual([2, 13]);
    expect(range(diadems, 'lifeLeech')).toEqual([3, 8]);
    expect(range(diadems, 'manaLeech')).toEqual([3, 8]);
    expect(range(unlit(diadems), 'attackRatingPoints')).toEqual([10, 120]);
    // Of Blight (24 over 75), of Venom (54 over 100), of Pestilence (103 over 125); Septic (31 over 50, level 1,
    // frequency 3) weighs 1 × 3 among the prefixes, as a circlet weighs D2's rows by level × frequency (HOR-1021), so a
    // few thousand rolls seldom show it.
    const seen = poisons(diadems);
    for (const dose of ['24/75', '54/100', '103/125']) expect(seen).toContain(dose);
    for (const dose of seen) expect(['31/50', '24/75', '54/100', '103/125']).toContain(dose);
    expect(affixWeights('Diadem', 'prefix', 85, 'magic').find((r) => r.name === 'Septic')?.weight).toBe(3);
    // A Circlet at item level 24 has affix level 27: of Craftsmanship 4-5 (15) and of Quality 6-7 (23, maxlevel 29).
    expect(values(rolls('Circlet', 10, 24, 3000), 'maxDamage')).toEqual([4, 5, 6, 7]);
  });

  test("D2's levels hold: nothing before its level, and a blank rare column on a magic item only", () => {
    // A ring at item level 13: no lifesteal (14) nor manasteal (25); at 20, of the Leech but not of the Bat.
    expect(values(rolls('Ring', 10, 13, 2000), 'lifeLeech')).toEqual([]);
    const ring20 = rolls('Ring', 10, 20, 2000);
    expect(values(ring20, 'lifeLeech')).toEqual([3, 4]);
    expect(values(ring20, 'manaLeech')).toEqual([]);
    // Gloves' of Readiness from 20, of Alacrity from 43: Chain Gloves (qlvl 12) at item level 30 have affix level 24.
    expect(values(rolls('Chain Gloves', 10, 30, 2000), 'attackSpeed')).toEqual([10]);
    // of Performance (ring,amul,circ) and the circlets' of Maiming have a blank rare column.
    const rares = [...rolls('Ring', 30, 99, 2000, 'rare'), ...rolls('Diadem', 30, 85, 2000, 'rare')];
    expect(Math.max(...values(rares, 'minDamage'))).toBe(9);
    expect(Math.max(...values(rares, 'maxDamage'))).toBe(8);
  });

  test('a shield rolls of Maiming from level 42, and nothing else of these', () => {
    // A Kite Shield (qlvl 15) at item level 60 has affix level 53.
    const shields = rolls('Kite Shield', 30, 60, 3000);
    expect(values(shields, 'maxDamage')).toEqual([3, 4]);
    expect(affixNames(shields)).toContain('of Maiming');
  });
});

describe('HOR-230: poison', () => {
  test("weapons roll D2's poison prefixes and suffixes, each with its row's length", () => {
    const swords = rolls('Short Sword', 30, 60, 6000);
    const names = affixNames(swords);
    for (const name of ['Septic', 'Envenomed', 'Corosive', 'Toxic', 'Pestilent', 'of Blight', 'of Venom', 'of Pestilence', 'of Anthrax']) {
      expect(names, name).toContain(name);
    }
    // magicprefix.txt group 140 and magicsuffix.txt group 16: mod1min over mod1param frames.
    expect(poisons(swords)).toEqual(new Set(['31/50', '41/75', '205/100', '308/125', '470/150', '24/75', '54/100', '103/125', '171/150']));
    // of Blight's first row (8 over 50) only up to affix level 4. The suffixes never on a sceptre, staff or orb (the
    // first row -scep,staf,orb, the rest -rod,orb); the prefixes (weap) on any weapon.
    expect(poisons(rolls('Short Sword', 0, 3, 3000))).toEqual(new Set(['31/50', '8/50']));
    for (const name of ['Scepter', 'Short Staff', 'Eagle Orb']) {
      const found = [...poisons([...rolls(name, 0, 3, 1000), ...rolls(name, 30, 60, 3000)])];
      expect(found.filter((p) => ['8/50', '24/75', '54/100', '103/125', '171/150'].includes(p)), name).toEqual([]);
      expect(found, name).toContain('31/50');
    }
  });

  test("its line is D2's: the dose over its seconds", () => {
    const line = (mods: Mod[]) =>
      describeItem(item('Short Sword', mods))
        .lines.filter((l) => !l.implicit)
        .map((l) => l.text);
    // of Venom: 54/256 a frame for 100 frames is 21 over 4 seconds.
    expect(line(pois(54, 100))).toEqual(['+21 Poison Damage over 4 Seconds']);
    expect(line(pois(31, 50))).toEqual(['+6 Poison Damage over 2 Seconds']);
    expect(line(pois(470, 150))).toEqual(['+275 Poison Damage over 6 Seconds']);
    // A prefix and a suffix are one line, as D2 sums the stats and averages the length (poison_count): 85 a frame
    // over 75 frames.
    expect(line([...pois(31, 50), ...pois(54, 100)])).toEqual(['+25 Poison Damage over 3 Seconds']);
    // By descpriority (poisonmindam 92): under the fire damage (102), over Life Stolen (88).
    expect(
      line([
        { stat: 'lifeLeech', value: 4 },
        ...pois(54, 100),
        { stat: 'fireMinDamage', value: 1 },
        { stat: 'fireMaxDamage', value: 5 },
      ]),
    ).toEqual(['Adds 1-5 Fire Damage', '+21 Poison Damage over 4 Seconds', '4% Life Stolen Per Hit']);
  });

  test("it does what a unique's same poison does: its dose a poison, no flat damage (HOR-3566)", () => {
    const unique = statMods(
      [
        { stat: 'poisonmindam', value: 54 },
        { stat: 'poisonmaxdam', value: 54 },
        { stat: 'poisonlength', value: 100 },
      ],
    );
    const magic = gearTotals({ weapon: item('Short Sword', pois(54, 100)) });
    const same = gearTotals({ weapon: item('Short Sword', unique) });
    expect(magic.poisonMinDamage).toBeCloseTo((54 * 100) / 256);
    expect([magic.poisonMinDamage, magic.poisonMaxDamage, magic.poisonFrames]).toEqual([same.poisonMinDamage, same.poisonMaxDamage, same.poisonFrames]);
    expect(magic.flatDamage).toBe(0);
    expect(magic.attackDamage).toBeCloseTo(gearTotals({ weapon: item('Short Sword', []) }).attackDamage);
  });
});

describe('HOR-230: Attack Rating', () => {
  test('weapons roll Bronze to Weird; Weird never on a rare, none on a caster weapon', () => {
    const axes = rolls('Berserker Axe', 30, 99, 4000);
    const names = affixNames(axes);
    for (const name of ['Bronze', 'Iron', 'Steel', 'Silver', 'Gold', 'Platinum', 'Meteoric', 'Strange', 'Weird']) expect(names, name).toContain(name);
    // att 10-20 to 301-450 (magicprefix.txt group 110).
    const [least, most] = range(axes, 'attackRatingPoints');
    expect(least).toBe(10);
    expect(most).toBeGreaterThan(400);
    expect(most).toBeLessThanOrEqual(450);
    expect(Math.max(...values(rolls('Berserker Axe', 30, 99, 3000, 'rare'), 'attackRatingPoints'))).toBeLessThanOrEqual(300);
    for (const name of ['Grim Wand', 'War Staff', 'Eagle Orb']) expect(values(unlit(rolls(name, 30, 85, 600)), 'attackRatingPoints'), name).toEqual([]);
  });

  test("its line is D2's, and it does what a unique's tohit does: a quarter of a percent of Attack Rating a point", () => {
    const ring = item('Ring', [{ stat: 'attackRatingPoints', value: 35 }]);
    expect(describeItem(ring).lines.map((l) => l.text)).toEqual(['+35 to Attack Rating']);
    // By descpriority (tohit 115): under +max damage (126), over the fire damage (102).
    const lines = describeItem(
      item('Ring', [
        { stat: 'fireMinDamage', value: 1 },
        { stat: 'fireMaxDamage', value: 4 },
        { stat: 'attackRatingPoints', value: 35 },
        { stat: 'maxDamage', value: 3 },
      ]),
    ).lines.map((l) => l.text);
    expect(lines).toEqual(['+3 to Maximum Damage', '+35 to Attack Rating', 'Adds 1-4 Fire Damage']);
    const unique = statMods([{ stat: 'tohit', value: 35 }]);
    expect(unique).toEqual([{ stat: 'attackRatingPoints', value: 35 }]);
    const t = gearTotals({ ring1: ring });
    expect(t.attackRating).toBeCloseTo(35 * 0.25);
    expect(gearTotals({ ring1: item('Ring', unique) })).toEqual(t);
    expect(gearProperties(t, 1)).toEqual([{ label: 'Attack Rating', value: '+35' }]);
    // Worn, more critical strikes, as a unique's Attack Rating gives (items.ts CRIT_PER_ATTACK_RATING, 6% for 75%).
    const p = newPlayer('barbarian', {} as HeroView);
    const crit = strikeStats(p).crit;
    applyGear(p, t, 1);
    expect(strikeStats(p).crit - crit).toBeCloseTo((35 * 0.25 * 0.06) / 75);
    applyGear(p, t, -1);
    expect(strikeStats(p).crit).toBeCloseTo(crit);
  });
});

describe('HOR-230: a save keeps the new mods, and nothing else gets in', () => {
  test('rolled rings, amulets, gloves, circlets and poison weapons come back as they were', () => {
    const items = [
      ...rolls('Ring', 30, 99, 300),
      ...rolls('Amulet', 30, 99, 300, 'rare'),
      ...rolls('Chain Gloves', 30, 70, 300),
      ...rolls('Diadem', 30, 85, 300),
      ...rolls('Short Sword', 30, 60, 300),
    ];
    const poisoned = items.filter((i) => i.mods.some((m) => m.stat === 'poisonMinDamage'));
    expect(poisoned.length).toBeGreaterThan(20);
    expect(items.filter((i) => i.mods.some((m) => m.stat === 'attackRatingPoints')).length).toBeGreaterThan(20);
    for (const i of items) expect(readItem(JSON.parse(JSON.stringify(i))), i.name).toEqual(i);
    for (const i of poisoned) {
      const back = readItem(JSON.parse(JSON.stringify(i)))!;
      expect(describeItem(back).lines.map((l) => l.text)).toEqual(describeItem(i).lines.map((l) => l.text));
    }
  });

  test('a length only on poison, a whole number of frames D2 can hold, and poison only with one', () => {
    const saved = (mods: unknown[]) => ({ id: 'x', base: 'Short Sword', type: 'weapon', rarity: 'magic', name: 'Septic Short Sword', level: 3, mods });
    // HOR-230's single poisonDamage comes back as the pair it is now (HOR-235).
    expect(readItem(saved([{ stat: 'poisonDamage', value: 31, length: 50 }]))?.mods).toEqual(pois(31, 50));
    expect(readItem(saved([{ stat: 'attackRatingPoints', value: 15 }]))?.mods).toEqual([{ stat: 'attackRatingPoints', value: 15 }]);
    for (const bad of [
      { stat: 'poisonDamage', value: 31 },
      { stat: 'poisonDamage', value: 31, length: 0 },
      { stat: 'poisonDamage', value: 31, length: 512 },
      { stat: 'poisonDamage', value: 31, length: 50.5 },
      { stat: 'poisonDamage', value: 31, length: '50' },
      { stat: 'poisonDamage', value: -31, length: 50 },
      { stat: 'poisonDamage', value: 5000, length: 50 },
      { stat: 'lifeLeech', value: 3, length: 50 },
      { stat: 'attackRatingPoints', value: 15, length: 50 },
    ]) {
      expect(readItem(saved([bad])), JSON.stringify(bad)).toBeNull();
    }
  });
});
