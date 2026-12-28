// The Barbarian's Whirlwind by D2 1.14's skills.txt (HOR-207): each hit is his weapon blow (Double Swing's here) at
// -50% damage, +8% a level.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { doubleSwingDamage, whirlDamage, whirlPercent } from '../src/game/classes/barbarian.ts';
import { d2Level } from '../src/game/gearHooks.ts';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("D2's Whirlwind (skills.txt calc1 ln12, Param1 -50, Param2 8)", () => {
  test('-50% at 1 point, -34% at 3, +102% at 20', () => {
    expect(whirlPercent(1)).toBe(-50);
    expect(whirlPercent(3)).toBe(-34);
    expect(whirlPercent(20)).toBe(102);
  });
});

describe("the Barbarian's Whirlwind (HOR-207)", () => {
  test("a hit is Double Swing's blow at Whirlwind's percent, at the D2 level a level here is worth", () => {
    expect(LEVELS.map(whirlDamage)).toEqual([9, 16, 28, 39, 55, 71, 93, 113]);
    for (const l of LEVELS) {
      expect(whirlDamage(l) / doubleSwingDamage(l)).toBeCloseTo(1 + whirlPercent(d2Level(l, 8)) / 100, 1);
    }
  });

  test('maxed, a hit is two blows', () => {
    expect(whirlDamage(8) / doubleSwingDamage(8)).toBeCloseTo(2.02, 1);
  });

  test('past level 8 (+skills from gear) the percent holds and the blow grows', () => {
    expect(whirlDamage(10) / doubleSwingDamage(10)).toBeCloseTo(2.02, 1);
  });

  test("the card reads D2's Damage line, -50% and +8% a point, +102% at its 20th (D2's recipe, HOR-6337)", () => {
    expect(SKILLS.whirlwind.describe(8)).toContain('hitting each 5 times a second for +102% weapon damage');
  });
});
