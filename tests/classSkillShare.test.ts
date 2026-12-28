// HOR-281: HOR-223's rule for the class's +skills (its trees and class skills together as one prefix family) holds
// beside D2's prefix rows (HOR-227, HOR-230). A prefix roll picks the class family with the chance it had beside this
// game's own prefix stats alone: 1 / (1 + those the base takes at that item level), however many D2 rows it also takes.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { classOfStat, treeOfStat } from '../src/game/classes/trees.ts';
import { itemAffixes, rollBase, type Item } from '../src/game/items.ts';
import { seedRandom } from './random.ts';

// 8,000: a share within 0.03 of its mark is over five standard errors, so no seed lands outside it by chance (HOR-1647).
const ROLLS = 8000;

/** A rolled (not automagic) mod of the class's own +skills family: one of its trees, or its class skills. */
const hasClassSkills = (item: Item, cls: ClassName) =>
  item.mods.some((mod) => !mod.auto && !mod.implicit && (classOfStat(mod.stat) === cls || treeOfStat(mod.stat)?.cls === cls));

/** The share of `ROLLS` rolls of `base` for `cls` at item level `ilvl` that carry the class's +skills: one seed's. */
function share(base: string, rarity: 'magic' | 'rare', ilvl: number, cls: ClassName) {
  seedRandom(ilvl * 7919 + base.length);
  let found = 0;
  for (let i = 0; i < ROLLS; i++) if (hasClassSkills(rollBase(base, rarity, 30, ilvl, cls), cls)) found++;
  return found / ROLLS;
}

// A magic item has a prefix half the time, as D2's (rollOn, HOR-1022): a prefix alone or with a suffix.
const PREFIX = 0.5;

describe("HOR-281: the class's +skills keep HOR-223's share of a prefix", () => {
  // [base, class, this game's own prefix stats the base takes besides the class's]: a weapon's +% Damage (Fine to
  // King's, D2's group 111 since HOR-232, which counts in its place), an amulet's or circlet's Magic Find (Fortuitous),
  // a Necromancer's head's Damage Reduction (D2's group 101), a circlet's Damage Reduction too (Strong to Blessed, D2's group 101 since HOR-258, likewise); none on an orb, a staff
  // or a wand. Each also takes D2's other prefix rows (Enhanced Damage, the elements, poison, Attack Rating, and since
  // HOR-258 the resistances and mana), which don't change the class's share.
  const CASES: [string, ClassName, number][] = [
    ['Eagle Orb', 'sorceress', 0],
    ['Short Staff', 'sorceress', 0],
    ['Wand', 'necromancer', 0],
    ['Gargoyle Head', 'necromancer', 1],
    ['Scepter', 'paladin', 1],
    ['Long Sword', 'barbarian', 1],
    ['Katar', 'assassin', 1],
    ['Amulet', 'sorceress', 1],
    ['Amulet', 'druid', 1],
    ['Circlet', 'sorceress', 2],
  ];
  // Item level 20, before the elements' prefixes and most of D2's rows; 60, with all of them.
  for (const ilvl of [20, 60]) {
    test.each(CASES)(`a magic %s for the %s, item level ${ilvl}: 1 / (1 + %i) of its prefixes`, (base, cls, own) => {
      const expected = PREFIX / (1 + own);
      const found = share(base, 'magic', ilvl, cls);
      expect(found).toBeGreaterThan(expected - 0.03);
      expect(found).toBeLessThan(expected + 0.03);
    });
  }

  // A rare's prefixes (HOR-922, D2 1.14's: items.ts rollRareAffixes): 3 to 6 affixes (1/8, 2/8, 3/8, 2/8), each a prefix
  // or a suffix on a coin toss and at most three a side, give 0, 1, 2 or 3 prefixes 2, 16, 42 and 68 times in 128,
  // where the item level opens plenty of both (it was always one or two, a prefix first).
  const PREFIXES = [2 / 128, 16 / 128, 42 / 128, 68 / 128];
  const atLeast = (n: number) => PREFIXES.slice(n).reduce((a, b) => a + b, 0);

  test("a base with no prefix stat of this game's own besides the class's takes the class's on a rare with any prefix", () => {
    for (const [base, cls] of [
      ['Eagle Orb', 'sorceress'],
      ['Wand', 'necromancer'],
    ] as const) {
      const found = share(base, 'rare', 60, cls);
      expect(found, base).toBeGreaterThan(atLeast(1) - 0.02);
      expect(found, base).toBeLessThan(atLeast(1) + 0.02);
    }
  });

  // HOR-353: a rare's second prefix. One from D2's other families (a resistance, mana, Attack Rating, an element) takes
  // the place of an own family, as an own prefix would have, so a base with one own family besides the class's gives
  // its second prefix to the class's +skills: every rare of it with two prefixes or more carries them, and one with a
  // single prefix half the time (main had a rare Necromancer head at 84% and a rare amulet at 76% in Normal Act IV,
  // before HOR-353). One with two own families (a circlet) has 1/3 with one prefix, 1/3 + 2/3 x 1/2 with two, all with three.
  describe('a rare: its first prefix from a D2 family without an heir takes an own family\'s place', () => {
    const ONE_OWN: [string, ClassName, number][] = [];
    for (const ilvl of [28, 60]) {
      for (const [base, cls] of [
        ['Gargoyle Head', 'necromancer'],
        ['Demon Head', 'necromancer'],
        ['Amulet', 'necromancer'],
        ['Amulet', 'sorceress'],
        ['Long Sword', 'barbarian'],
      ] as const) {
        ONE_OWN.push([base, cls, ilvl]);
      }
    }
    test.each(ONE_OWN)("a rare %s for the %s, item level %i, has the class's +skills with two prefixes, half the time with one", (base, cls, ilvl) => {
      const expected = atLeast(2) + PREFIXES[1] / 2;
      const found = share(base, 'rare', ilvl, cls);
      expect(found).toBeGreaterThan(expected - 0.03);
      expect(found).toBeLessThan(expected + 0.03);
    });
    test.each([28, 60])('a rare Circlet for the sorceress, item level %i', (ilvl) => {
      const expected = PREFIXES[1] / 3 + PREFIXES[2] * (2 / 3) + PREFIXES[3];
      const found = share('Circlet', 'rare', ilvl, 'sorceress');
      expect(found).toBeGreaterThan(expected - 0.03);
      expect(found).toBeLessThan(expected + 0.03);
    });
  });

  test('D2 prefixes still roll in the rest: a magic Long Sword at item level 60 has its D2 prefix families', () => {
    seedRandom(281);
    const stats = new Set<string>();
    const names = new Set<string>();
    for (let i = 0; i < ROLLS; i++) {
      const item = rollBase('Long Sword', 'magic', 30, 60, 'barbarian');
      if (hasClassSkills(item, 'barbarian')) continue;
      for (const mod of item.mods) stats.add(mod.stat);
      for (const name of itemAffixes(item)) names.add(name);
    }
    for (const stat of ['enhancedDamage', 'attackRatingPoints', 'fireMinDamage', 'coldMinDamage', 'lightningMinDamage', 'poisonMinDamage']) {
      expect(stats, stat).toContain(stat);
    }
    // The +% Damage family's place is D2's group 111 (HOR-232): Sharp to Lord's at affix level 60.
    for (const name of ['Sharp', 'Fine', "Warrior's", "Soldier's", "Knight's", "Lord's"]) expect(names, name).toContain(name);
    expect(stats).not.toContain('damage');
  });
});

describe("HOR-1020, HOR-1022: D2's own rules for a class's +skills and a magic item's affixes", () => {
  test('a rare takes one +skills prefix at most (magicprefix.txt group 125)', () => {
    for (const [base, cls] of [['Swirling Crystal', 'sorceress'], ['Grave Wand', 'necromancer'], ['Rune Scepter', 'paladin']] as const) {
      for (let i = 0; i < 2000; i++) {
        const item = rollBase(base, 'rare', 30, 85, cls);
        const skills = item.mods.filter((m) => !m.auto && !m.implicit && (classOfStat(m.stat) === cls || treeOfStat(m.stat)?.cls === cls));
        expect(skills.length, `${base}: ${item.mods.map((m) => m.stat).join(', ')}`).toBeLessThanOrEqual(1);
      }
    }
  });
});
