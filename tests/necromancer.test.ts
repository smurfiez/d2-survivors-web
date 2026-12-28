// The Necromancer's Teeth by D2 1.14's skills.txt and missiles.txt (HOR-264): D2's teeth a cast at the D2 level a level
// here is worth, each at D2's ratio to Fire Bolt, recharging as Charged Bolt does (the same mana); and the cast and the
// character screen's hit staying one number.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { d2Level } from '../src/game/gearHooks.ts';
import { D2_TEETH, D2_TEETH_MANA, teethCooldown, teethCount, teethDamage } from '../src/game/classes/necromancer.ts';
import { chargedBoltCooldown, D2_CHARGED_BOLT_MANA, D2_FIRE_BOLT, fireBoltDamage } from '../src/game/classes/sorceress.ts';
import { build, measure } from './castWorld.ts';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("D2's Teeth (skills.txt Teeth: EMin 4-8, +2..5 and +2..6 a level, HitShift 7; calc1 min(ln12, 24))", () => {
  test("the damage columns: 3 a tooth at 1 point, 5 at 3, 27 at 20", () => {
    expect(D2_TEETH(1)).toBe(3);
    expect(D2_TEETH(3)).toBe(5);
    expect(D2_TEETH(20)).toBe(27);
    // Fire Bolt's at the same points: Teeth deals two-thirds of it at 3 points and half at 20.
    expect(D2_TEETH(3) / D2_FIRE_BOLT(3)).toBeCloseTo(0.67, 2);
    expect(D2_TEETH(20) / D2_FIRE_BOLT(20)).toBeCloseTo(0.51, 2);
  });

  test('teeth a cast are 2, +1 a D2 level, at most 24: 4 at level 1 and 21 at 8 (were 2 and 9)', () => {
    expect(LEVELS.map(teethCount)).toEqual([4, 6, 9, 11, 14, 16, 19, 21]);
    for (const l of LEVELS) expect(teethCount(l)).toBe(2 + d2Level(l, 8) - 1);
    // +skills from gear: D2 caps it at 24.
    expect(teethCount(9)).toBe(24);
    expect(teethCount(14)).toBe(24);
  });

  test("a tooth is Fire Bolt's bolt here times D2's ratio, never less than the level before", () => {
    expect(LEVELS.map(teethDamage)).toEqual([14, 17, 19, 21, 22, 24, 24, 25]);
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      expect(teethDamage(l) / fireBoltDamage(l)).toBeCloseTo(D2_TEETH(d2) / D2_FIRE_BOLT(d2), 1);
    }
    for (let l = 2; l <= 12; l++) expect(teethDamage(l)).toBeGreaterThanOrEqual(teethDamage(l - 1));
  });

  test('a whole cast stands to a Fire Bolt as D2\'s does (it was 0.43 of it at level 1 and 0.57 at 8)', () => {
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      const here = (teethCount(l) * teethDamage(l)) / fireBoltDamage(l);
      const d2Cast = ((2 + d2 - 1) * D2_TEETH(d2)) / D2_FIRE_BOLT(d2);
      expect(here / d2Cast, `level ${l}`).toBeGreaterThan(0.9);
      expect(here / d2Cast, `level ${l}`).toBeLessThan(1.1);
    }
  });

  test("its mana is Charged Bolt's, so it recharges as Charged Bolt does: 1.36 s at level 1 to 0.59 s at 8", () => {
    for (let d2 = 1; d2 <= 24; d2++) expect(D2_TEETH_MANA(d2)).toBe(D2_CHARGED_BOLT_MANA(d2));
    for (const l of LEVELS) expect(teethCooldown(l)).toBeCloseTo(chargedBoltCooldown(l), 9);
    expect(teethCooldown(1)).toBeCloseTo(1.36, 2);
    expect(teethCooldown(8)).toBeCloseTo(0.59, 2);
    expect(SKILLS.teeth.cooldown(1)).toBe(teethCooldown(1));
  });

  test('its card says what a cast throws', () => {
    expect(SKILLS.teeth.describe(1)).toBe('Fires 4 teeth at the nearest monster for 14 damage each.');
    expect(SKILLS.teeth.describe(8)).toBe('Fires 21 teeth at the nearest monster for 25 damage each.');
  });

  test('a cast throws its teeth, each hitting for the hit the character screen shows', () => {
    const { cast, hits, shown } = measure('necromancer', build({ teeth: 3 }), 'teeth');
    expect(cast).toBe(true);
    expect(shown!.hits).toBe(teethCount(3));
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h).toBeCloseTo(shown!.min, 6);
  });
});
