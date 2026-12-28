// The Amazon's bow shots by D2 1.14's skills.txt (HOR-205): Fire and Cold Arrow are the bow's shot plus their element,
// so they out-damage Magic Arrow at every level as D2's do, and Ice Arrow never deals less than the Cold Arrow it evolves.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { coldArrowDamage, fireArrowDamage, ICE_ARROW_DAMAGE, magicArrowDamage } from '../src/game/classes/amazon.ts';
import { d2SkillDamage } from '../src/game/classes/d2Damage.ts';

describe("D2's skill damage columns", () => {
  test("Fire Arrow's EMin/EMax at HitShift 8: 1-4, +2 a level to 8, +3 to 16, then +6 and +7", () => {
    const fire = (level: number) => [d2SkillDamage(1, [2, 3, 6, 12, 24], 8, level), d2SkillDamage(4, [2, 3, 7, 14, 27], 8, level)];
    expect(fire(1)).toEqual([1, 4]);
    expect(fire(8)).toEqual([15, 18]);
    expect(fire(16)).toEqual([39, 42]);
    expect(fire(20)).toEqual([63, 70]);
  });

  test("Cold Arrow's at HitShift 7 are halved: 3-4, +2 a level", () => {
    const cold = (level: number) => [d2SkillDamage(6, [4, 5, 8, 16, 42], 7, level), d2SkillDamage(8, [4, 5, 9, 17, 44], 7, level)];
    expect(cold(1)).toEqual([3, 4]);
    expect(cold(8)).toEqual([17, 18]);
  });
});

describe("the Amazon's bow shots (HOR-205)", () => {
  test('Magic Arrow keeps its numbers', () => {
    expect([1, 2, 8].map(magicArrowDamage)).toEqual([14, 20, 56]);
  });

  test('Fire and Cold Arrow out-damage Magic Arrow at every level, more the higher they go', () => {
    let fireRatio = 0;
    for (let l = 1; l <= 8; l++) {
      const ratio = fireArrowDamage(l) / magicArrowDamage(l);
      expect(ratio, `Fire Arrow ${l}`).toBeGreaterThan(Math.max(1.5, fireRatio));
      expect(coldArrowDamage(l) / magicArrowDamage(l), `Cold Arrow ${l}`).toBeGreaterThan(1.5);
      fireRatio = ratio;
    }
    // D2's 3 and 20 points with her Short Bow: Fire Arrow 9.6 and 69.6 against Magic Arrow's 6.1 and 23.1.
    expect([fireArrowDamage(1), fireArrowDamage(8)]).toEqual([22, 169]);
    expect([coldArrowDamage(1), coldArrowDamage(8)]).toEqual([24, 140]);
  });

  test('past level 8 (+skills from gear) they keep their level-8 ratio and grow with Magic Arrow', () => {
    expect(fireArrowDamage(10) / magicArrowDamage(10)).toBeCloseTo(fireArrowDamage(8) / magicArrowDamage(8), 1);
  });

  test('Ice Arrow deals a maxed Cold Arrow, and Fire Arrow no longer splashes', () => {
    expect(ICE_ARROW_DAMAGE).toBe(coldArrowDamage(8));
    expect(SKILLS.iceArrow.describe(1)).toContain(`${coldArrowDamage(8)} damage`);
    expect(SKILLS.fireArrow.describe(1)).toBe('Fires 1 arrow of 22 fire damage.');
  });
});
