// HOR-9000 (#general-chat, 2 Dec: a Barbarian's first pick deals from 96 bases, a Sorceress's from 59, so a Ring came to
// him about a third less often; players farmed rings on another class). The owner, 3 Dec: "no, if any increase the
// chance of anu/ring a bit." So the base cards stay one pool a class, and the Ring and the Amulet weigh JEWELLERY_WEIGHT
// in it, every other base 1: each class sees them more often (a Barbarian's Ring in a deal from 4.2% to about 6.1%, past
// what a class with fewer bases saw), and every other base keeps its share against the rest.
import { describe, expect, test } from 'vitest';
import { baseWeight, CARD_COUNT, craftBases, dealCards, JEWELLERY_BASES, JEWELLERY_WEIGHT, newCraft } from '../src/game/craft.ts';

const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;

/**
 * The chance a given one of the two jewellery bases is among the CARD_COUNT cards, drawn without putting back from `n`
 * bases where the two weigh `w` and the rest 1: exact, by each draw's odds.
 */
function jewelChance(n: number, w: number): number {
  const next = (draws: number, otherTaken: boolean, others: number): number => {
    if (draws === CARD_COUNT) return 0;
    const total = w + (otherTaken ? 0 : w) + (n - 2 - others);
    return w / total + (otherTaken ? 0 : (w / total) * next(draws + 1, true, others)) + ((n - 2 - others) / total) * next(draws + 1, otherTaken, others + 1);
  };
  return next(0, false, 0);
}

/** How often `base` is among the first pick's cards over `deals` crafts of `cls`, each its own seed. */
function seen(cls: (typeof CLASSES)[number], base: string, deals: number): number {
  let n = 0;
  for (let seed = 1; seed <= deals; seed++) if (dealCards(newCraft(cls, seed, 0)).some((c) => c.line === base)) n++;
  return n / deals;
}

describe("Tools of the Trade's base cards weigh the Ring and the Amulet more (HOR-9000)", () => {
  test('the Ring and the Amulet weigh JEWELLERY_WEIGHT, a little over every other base, which weighs 1', () => {
    expect(JEWELLERY_WEIGHT).toBe(1.5);
    for (const base of JEWELLERY_BASES) expect(baseWeight(base)).toBe(JEWELLERY_WEIGHT);
    for (const base of ['Executioner Sword', 'Swirling Crystal', 'Arrows', 'Tiara']) expect(baseWeight(base)).toBe(1);
  });

  test("a Barbarian's deal holds a Ring about 6.1% of the time, up from 4.2% (4 cards of 96)", () => {
    const n = craftBases('barbarian').length;
    expect(jewelChance(n, 1)).toBeCloseTo(CARD_COUNT / n, 6);
    const want = jewelChance(n, JEWELLERY_WEIGHT);
    expect(want).toBeGreaterThan(0.058);
    // 20,000 seeded deals: the share's spread is about 0.17 points, so 0.6 is over three of them.
    expect(Math.abs(seen('barbarian', 'Ring', 20_000) - want)).toBeLessThan(0.006);
  });

  test('every class sees each of them more often than its share of the pool alone gave it', () => {
    for (const cls of CLASSES) {
      const n = craftBases(cls).length;
      expect(jewelChance(n, JEWELLERY_WEIGHT), cls).toBeGreaterThan((CARD_COUNT / n) * 1.4);
    }
    const sorc = jewelChance(craftBases('sorceress').length, JEWELLERY_WEIGHT);
    expect(Math.abs(seen('sorceress', 'Amulet', 20_000) - sorc)).toBeLessThan(0.008);
  });

  test('a deal is still four bases of the class, none twice, the same for the same seed', () => {
    for (const cls of CLASSES) {
      const pool = new Set(craftBases(cls));
      for (let seed = 1; seed <= 200; seed++) {
        const lines = dealCards(newCraft(cls, seed, 0)).map((c) => c.line);
        expect(lines.length).toBe(CARD_COUNT);
        expect(new Set(lines).size).toBe(CARD_COUNT);
        expect(lines.every((line) => pool.has(line))).toBe(true);
        expect(dealCards(newCraft(cls, seed, 0)).map((c) => c.line)).toEqual(lines);
      }
    }
  });

  test('every other base keeps its share against the rest: two weapons of a Barbarian come about as often as each other', () => {
    const a = seen('barbarian', 'Executioner Sword', 20_000);
    const b = seen('barbarian', 'Tiara', 20_000);
    expect(Math.abs(a - b)).toBeLessThan(0.007);
  });
});
