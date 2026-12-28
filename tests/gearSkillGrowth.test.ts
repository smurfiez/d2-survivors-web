// Gear's +skills grow a spell, trap or summon along D2's own curve, each gear level worth 2.5 of D2's (HOR-3526), 4 for
// the Sorceress's, the Necromancer's, the Druid's and the Assassin's (HOR-4195, tests/casterDamage.test.ts).
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { d2GearGrowth, d2SkillDamage, GEAR_D2_LEVELS } from '../src/game/classes/d2Damage.ts';
import { ALL_SKILLS, kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { softScale } from '../src/game/skills.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

/**
 * Skill `id` of `cls` at its card's top (an evolution's one level) with `bonus` from gear: its growth, and without D2's.
 * `as`: the class casting it, when it isn't hers (an item's cast).
 */
function growth(cls: ClassName, id: string, bonus: number, as: ClassName = cls) {
  const def = ((kitFor(cls)?.skills ?? ALL_SKILLS) as Record<string, any>)[id];
  const player = castWorld(as).player;
  const level = def.evolved ? 1 : def.maxLevel;
  return { now: softScale(player, def, level, bonus, id), own: softScale(player, def, level, bonus) };
}

describe("D2's curve for gear's +skills (HOR-3526)", () => {
  test("D2 1.14d's breakpoints: a column rises by its first step over levels 2-8, then 9-16, 17-22, 23-28, 29 on", () => {
    // Meteor's summed min and max (skills.txt EMin 80 / EMax 100, EMinLev 23 39 79 81 83, EMaxLev 25 41 81 83 85).
    const meteor = (level: number) => d2SkillDamage(180, [48, 80, 160, 164, 168], 8, level);
    expect(meteor(8)).toBe(180 + 7 * 48);
    expect(meteor(20)).toBe(180 + 7 * 48 + 8 * 80 + 4 * 160);
    expect(meteor(30)).toBe(180 + 7 * 48 + 8 * 80 + 6 * 160 + 6 * 164 + 2 * 168);
  });

  test('a gear level is a card level, 2.5 of D2s: card 8 stands for D2s 20', () => {
    expect(GEAR_D2_LEVELS).toBe(2.5);
    const meteor = (level: number) => d2SkillDamage(180, [48, 80, 160, 164, 168], 8, level);
    // An evolution stands at D2's 20, its base maxed: +15 is D2's 57.5.
    expect(d2GearGrowth('meteor', true, 1, 1, 15)).toBeCloseTo(meteor(57.5) / meteor(20));
    // A base skill at card 4 of 8 stands at D2's 10.
    const lightning = (level: number) => d2SkillDamage(41, [8, 12, 20, 28, 36], 8, level);
    expect(d2GearGrowth('lightning', false, 4, 8, 2)).toBeCloseTo(lightning(15) / lightning(10));
  });

  test('a spell grows by D2s curve where it beats the old growth: Meteor, Blizzard, Poison Nova, Fist of the Heavens, Armageddon', () => {
    for (const [cls, id] of [['sorceress', 'meteor'], ['sorceress', 'blizzard'], ['necromancer', 'poisonNova'], ['paladin', 'fistOfTheHeavens'], ['druid', 'armageddon']] as const) {
      const { now, own } = growth(cls, id, 15);
      expect(now, id).toBeGreaterThan(own * 1.3);
    }
    // 4.49 at 2.5 of D2's a gear level (a Barbarian's cast of it); 6.59 at the casters' 4 (HOR-4195), the Paladin's too
    // since HOR-8669.
    expect(growth('sorceress', 'meteor', 15).now).toBeCloseTo(6.59, 1);
    expect(growth('sorceress', 'meteor', 15, 'barbarian').now).toBeCloseTo(4.49, 1);
  });

  test("a skill grows no faster than the one it evolves into (HOR-387): Fire Bolt to Fire Ball's, Bone Spear to Bone Spirit's", () => {
    for (const [cls, id, into] of [['sorceress', 'fireBolt', 'fireBall'], ['necromancer', 'boneSpear', 'boneSpirit'], ['druid', 'twister', 'tornado']] as const)
      for (const bonus of [5, 15]) expect(growth(cls, id, bonus).now, id).toBeLessThanOrEqual(Math.max(growth(cls, into, bonus).now, growth(cls, id, bonus).own) + 1e-9);
    expect(growth('sorceress', 'fireBolt', 15).now).toBeCloseTo(growth('sorceress', 'fireBall', 15).now);
  });

  test("where D2's curve grows less, the old growth stays: Frozen Orb, Chain Lightning, Bone Spirit at 2.5 a gear level (an item's cast for a Barbarian)", () => {
    for (const [cls, id] of [['sorceress', 'frozenOrb'], ['sorceress', 'chainLightning'], ['necromancer', 'boneSpirit']] as const) {
      const { now, own } = growth(cls, id, 15, 'barbarian');
      expect(now, id).toBe(own);
    }
  });

  test("weapon skills and skills with no D2 damage row keep their own growth: Zeal, Whirlwind, Strafe, Skeletal Mage", () => {
    for (const [cls, id] of [['paladin', 'zeal'], ['barbarian', 'whirlwind'], ['amazon', 'strafe'], ['necromancer', 'raiseSkeletalMage']] as const) {
      const { now, own } = growth(cls, id, 15);
      expect(now, id).toBe(own);
    }
  });

  test('no damage skill of any class grows less with gear than before, at any bonus', () => {
    for (const cls of CLASSES)
      for (const [id, def] of Object.entries(kitFor(cls)!.skills as Record<string, any>)) {
        if (!def.damage) continue;
        for (const bonus of [1, 3, 7, 12, 20]) {
          const { now, own } = growth(cls, id, bonus);
          expect(now, `${cls} ${id} +${bonus}`).toBeGreaterThanOrEqual(own);
        }
      }
  });
});
