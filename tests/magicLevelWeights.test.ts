// HOR-1021: three of D2's affix rules (D2MOO ItemsMagic.cpp). On a base with a weapons.txt or armor.txt magic lvl (the
// orbs, the staves, the Normal and Exceptional wands, the circlets) D2 weighs each row by its level × its frequency
// (ComputeAffixFrequency), elsewhere by its frequency; the Elite wands have no magic lvl in 1.14; and automagic rolls
// as an affix within its group: by the affix level, without the blank-rare rows on a rare, at the same weight.
import { describe, expect, test } from 'vitest';
import { affixLevel, affixWeights, baseList, rollBase, type Item } from '../src/game/items.ts';
import { seedRandom } from './random.ts';

const base = (name: string) => baseList().find((b) => b.name === name)!;
const weight = (name: string, kind: 'prefix' | 'suffix', ilvl: number, affix: string) =>
  affixWeights(name, kind, ilvl, 'magic').filter((r) => r.name === affix).map((r) => r.weight);

describe('level × frequency on a base with a magic lvl', () => {
  test("an orb's, a wand's and a circlet's rows weigh their level × their frequency", () => {
    expect(weight('Swirling Crystal', 'suffix', 85, 'of the Magus')).toEqual([29 * 5]);
    expect(weight('Swirling Crystal', 'suffix', 85, 'of Negation')).toEqual([42 * 4]);
    expect(weight('Grave Wand', 'suffix', 60, 'of the Vampire')).toEqual([56 * 7]);
    expect(weight('Diadem', 'prefix', 85, 'Saintly')).toEqual([31 * 7]);
  });

  test('a base without one keeps the frequency alone: a sword, an armour, a ring, an Elite wand', () => {
    expect(weight('Phase Blade', 'suffix', 85, 'of the Vampire')).toEqual([7]);
    expect(weight('Archon Plate', 'prefix', 85, 'Saintly')).toEqual([7]);
    expect(weight('Lich Wand', 'suffix', 85, 'of the Vampire')).toEqual([7]);
  });

  test("the top rows come about twice as often as before, and the class's +skills keep their share", () => {
    seedRandom(1021);
    const ROLLS = 8000;
    let magus = 0;
    let suffixes = 0;
    let classSkills = 0;
    for (let i = 0; i < ROLLS; i++) {
      const item = rollBase('Swirling Crystal', 'magic', 30, 85, 'sorceress');
      if (item.name.endsWith(' of the Magus')) magus++;
      if (/ of /.test(item.name)) suffixes++;
      if (item.mods.some((m) => !m.auto && /skill/i.test(m.stat))) classSkills++;
    }
    // D2's share of the Magus among the orb's suffixes at affix level 86: 29 × 5 of all its rows' level × frequency.
    const rows = affixWeights('Swirling Crystal', 'suffix', 85, 'magic');
    const p = (29 * 5) / rows.reduce((sum, r) => sum + r.weight, 0);
    expect(Math.abs(magus / suffixes - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / suffixes));
    // An orb's prefix is always the class's (no own family, HOR-281), and a magic item has one half the time.
    expect(Math.abs(classSkills / ROLLS - 0.5)).toBeLessThan(0.03);
  });
});

describe('the Elite wands have no magic lvl', () => {
  test("their affix level takes half their qlvl off, as D2's: 71 at item level 85, 73 for the Unearthed Wand", () => {
    expect(['Polished Wand', 'Ghost Wand', 'Lich Wand', 'Unearthed Wand'].map((n) => affixLevel(base(n), 85))).toEqual([71, 71, 71, 73]);
    expect(affixLevel(base('Polished Wand'), 70)).toBe(43); // 70 − 55/2
    // The Normal and Exceptional wands keep theirs: item level + 1.
    expect(affixLevel(base('Grave Wand'), 60)).toBe(61);
    expect(affixLevel(base('Wand'), 20)).toBe(21);
  });
});

describe('automagic as an affix of its group', () => {
  const autos = (name: string, rarity: 'normal' | 'magic' | 'rare', ilvl: number, cls: 'amazon' | 'sorceress' | 'paladin' | 'necromancer') => {
    seedRandom(ilvl * 17 + name.length);
    return Array.from({ length: 4000 }, () => rollBase(name, rarity, 30, ilvl, cls).mods.filter((m) => m.auto));
  };
  const most = (rolls: Item['mods'][], stat?: string) => Math.max(...rolls.flatMap((mods) => mods.filter((m) => !stat || m.stat === stat).map((m) => m.value)));

  test("a rare never has a blank-rare row: Archer's +3, of the Colossus, Chromatic, of Anthrax", () => {
    expect(most(autos('Grand Matron Bow', 'rare', 85, 'amazon'))).toBe(2);
    expect(most(autos('Eldritch Orb', 'rare', 85, 'sorceress'), 'life')).toBe(40);
    expect(most(autos('Eldritch Orb', 'rare', 85, 'sorceress'), 'mana')).toBe(60);
    expect(most(autos('Sacred Targe', 'rare', 85, 'paladin'), 'fireResist')).toBe(35);
    expect(most(autos('Bloodlord Skull', 'rare', 85, 'necromancer'), 'poisonMinDamage')).toBeLessThan(most(autos('Bloodlord Skull', 'magic', 85, 'necromancer'), 'poisonMinDamage'));
    // A magic one can: Archer's at affix level 71.
    expect(most(autos('Grand Matron Bow', 'magic', 85, 'amazon'))).toBe(3);
    // Seven times 4,000 rolls: about 4.6 to 5.1 s alone on the Windows PC, so vitest's 5 s failed it under any load (HOR-6518).
  }, 30_000);

  test("its rows go by the affix level, not the item level: no Archer's below affix level 60", () => {
    const stag = base('Stag Bow');
    expect(affixLevel(stag, 60)).toBeLessThan(60);
    expect(most(autos('Stag Bow', 'magic', 60, 'amazon'))).toBe(2);
  });

  test("an orb's rows weigh level × frequency: its top life row nine times in a hundred, its first under one", () => {
    const rolls = autos('Eldritch Orb', 'magic', 85, 'sorceress').flat();
    const share = (min: number, max: number) => rolls.filter((m) => m.stat === 'life' && m.value >= min && m.value <= max).length / rolls.length;
    // automagic.txt group 303 at affix level 86 weighs 821 in all: of the Colossus 75 × 1 (9.1%), of the Jackal 1 × 6
    // (0.7%). By frequency alone they were 3% and 17%.
    expect(share(41, 60)).toBeGreaterThan(0.07);
    expect(share(1, 5)).toBeLessThan(0.015);
  });
});
