// HOR-2408: every -% to an element's resistance can break that element's immunity, by the fifth curses and auras take
// (the user, 22 Oct), where D2's pierce never lowers an immune's (SUnitDmg.cpp nPierceStatId). Gear's -% to Enemy
// Resistance and Cold Mastery's (D2's passive_cold_pierce, HOR-1014) land in full under 100 and at a fifth on what's
// still 100 or more, after Lower Resist, a curse and an aura have lowered it. No source lowers less than it did. The
// Sorceress's three masteries are that stat, at a quarter of Cold Mastery's D2 curve (sorceress.ts MASTERY_SHARE).
import { describe, expect, test } from 'vitest';
import { heroShare, isImmune, resistance } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { masteryDamage } from '../src/game/classes/sorceress.ts';
import type { Element, Enemy, Player } from '../src/game/types.ts';

const ELEMENTS = ['fire', 'cold', 'lightning', 'poison'] as const;

/** A monster of D2's `resists`, under an aura's `aura` points off fire, cold and lightning until time 10. */
function monster(resists: Partial<Record<Element, number>>, aura = 0): Enemy {
  const e = { dead: false, rank: 'normal', type: { immune: [], resists } } as unknown as Enemy;
  if (aura) e.lowered = { aura: { by: { fire: aura, cold: aura, lightning: aura }, until: 10 } };
  return e;
}

/** A Sorceress with gear's `pierce` of each element and the Necromancer's Lower Resist at `lower` points. */
function hero(pierce: number, lower = 0): Player {
  const p = newPlayer('sorceress', {} as HeroView);
  p.pierce = Object.fromEntries(ELEMENTS.map((element) => [element, pierce]));
  if (lower) p.lowerResist = lower;
  return p;
}

const resist = (player: Player, e: Enemy, element: Element) => resistance({ time: 0, player }, e, element);

/** What resistance() gave before HOR-2408: gear's -% only while the resistance was under 100. */
function before(player: Player, e: Enemy, element: Element) {
  const base = e.type.resists![element] ?? 0;
  const cut = (by: number) => (base >= 100 ? Math.trunc(by / 5) : by);
  let r = base - cut(e.lowered?.aura?.by[element] ?? 0);
  if (player.lowerResist && element !== 'physical' && element !== 'magic') r -= cut(player.lowerResist);
  const pierce = player.pierce?.[element] ?? 0;
  if (pierce && r < 100) r -= pierce;
  return Math.max(-100, r);
}

describe("gear's -% to Enemy Resistance breaks an immunity at a fifth (HOR-2408)", () => {
  for (const element of ELEMENTS) {
    test(`${element}: -20% takes a 100% immune to 96 and a 110% one to 106, still immune`, () => {
      const p = hero(20);
      expect(resist(p, monster({ [element]: 100 }), element)).toBe(96);
      expect(isImmune({ time: 0, player: p }, monster({ [element]: 100 }), element)).toBe(false);
      expect(resist(p, monster({ [element]: 110 }), element)).toBe(106);
      expect(isImmune({ time: 0, player: p }, monster({ [element]: 110 }), element)).toBe(true);
    });

    test(`${element}: once Lower Resist has broken it, gear's lands in full, as before`, () => {
      // 110 less a fifth of Lower Resist's 62 is 98, then -20: 78.
      expect(resist(hero(20, 62), monster({ [element]: 110 }), element)).toBe(78);
    });

    test(`${element}: in full under 100, as D2's`, () => {
      expect(resist(hero(20), monster({ [element]: 50 }), element)).toBe(30);
    });
  }

  test("Conviction's -40 on a 150% lightning immune (142), then gear's -20 at a fifth: 138", () => {
    expect(resist(hero(20), monster({ lightning: 150 }, 40), 'lightning')).toBe(138);
  });

  test("the character screen counts it: Griffon's Eye's -20% on a 100% immune is 4% of a hit", () => {
    expect(heroShare(hero(20), 'lightning', 100)).toBeCloseTo(0.04, 10);
  });

  test('no source lowers a resistance less than it did, for every element, resistance and mix of them', () => {
    for (const element of ELEMENTS)
      for (let base = -50; base <= 210; base += 5)
        for (const pierce of [0, 5, 20, 45, 115])
          for (const lower of [0, 31, 62])
            for (const aura of [0, 40, 150]) {
              const p = hero(pierce, lower);
              const e = monster({ [element]: base }, element === 'poison' ? 0 : aura);
              expect(resist(p, e, element)).toBeLessThanOrEqual(before(p, e, element));
            }
  });
});

const MASTERIES = [
  ['fireMastery', 'fire', 'cold'],
  ['coldMastery', 'cold', 'lightning'],
  ['lightningMastery', 'lightning', 'fire'],
] as const;

describe("the Sorceress's masteries are -% to Enemy Resistance of their element, and break its immunity at a fifth (HOR-2408)", () => {
  /** A Sorceress with `id` at card level `level`. */
  function mastered(id: (typeof MASTERIES)[number][0], level: number) {
    const p = newPlayer('sorceress', {} as HeroView);
    PASSIVES[id].apply(p, level, 0);
    return p;
  }

  for (const [id, element, other] of MASTERIES) {
    test(`${id}: -9% at its first level, -29% at its fifth and -49% at its ninth, and +% damage again (HOR-7534)`, () => {
      expect(mastered(id, 1).pierce?.[element]).toBe(9);
      expect(mastered(id, 5).pierce?.[element]).toBe(29);
      expect(mastered(id, 9).pierce?.[element]).toBe(49);
      expect(mastered(id, 5).mastery[element]).toBeCloseTo(1 + masteryDamage(element, 5) / 100, 9);
      expect(masteryDamage(element, 5)).toBeGreaterThan(0);
    });

    test(`${id}: a 100% immune under level 5 sits at 95, a 110% one at 105, a 50% monster at 21`, () => {
      expect(resist(mastered(id, 5), monster({ [element]: 100 }), element)).toBe(95);
      expect(resist(mastered(id, 5), monster({ [element]: 110 }), element)).toBe(105);
      expect(resist(mastered(id, 5), monster({ [element]: 50 }), element)).toBe(21);
    });

    test(`${id}: stacks with gear's -%, goes back to gear's alone as it's taken off, and lowers only ${element}`, () => {
      const p = mastered(id, 9);
      p.pierce![element]! += 20;
      // 69 at a fifth: 13 off a 110% immune.
      expect(resist(p, monster({ [element]: 110 }), element)).toBe(97);
      PASSIVES[id].apply(p, 0, 9);
      expect(p.pierce?.[element]).toBe(20);
      expect(resist(mastered(id, 5), monster({ [other]: 100 }), other)).toBe(100);
    });
  }
});
