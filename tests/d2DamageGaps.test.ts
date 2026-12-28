// HOR-5249: the classes' damage skills against D2 1.14d's: what each gap it fixed now reads.
import { describe, expect, test } from 'vitest';
// The kits first, as the game loads them: a class's file alone comes back round to them.
import { SKILLS, synergiesOf } from '../src/game/skills.ts';
import { attackTime } from '../src/game/attack.ts';
import { CLASS_PASSIVES } from '../src/game/classes/index.ts';
import { d2GearGrowth } from '../src/game/classes/d2Damage.ts';

const passive = (id: string) => (CLASS_PASSIVES as unknown as Record<string, { at?: (l: number) => string }>)[id];

describe("D2's numbers where the kits fell short", () => {
  test("Iron Maiden returns ln56's 200% +25% a D2 level, the Iron Golem's Thorns ln12's 435% at 20", () => {
    expect(SKILLS.ironMaiden.describe(8)).toContain('675%');
    expect(SKILLS.ironMaiden.describe(1)).toContain('250%');
    expect(SKILLS.ironGolem.describe(1)).toContain('435%');
  });

  test('Claw Mastery gives passive_mastery_melee_dmg ln34 at the D2 level', () => {
    expect(passive('clawMastery').at!(5)).toContain('+111%');
    expect(passive('clawMastery').at!(1)).toContain('+47%');
  });

  test("Sacrifice swings as often as his Attack, D2's A1 at the weapon's speed", () => {
    expect(SKILLS.sacrifice.cooldown(1)).toBeCloseTo(attackTime('paladin'), 10);
    expect(SKILLS.sacrifice.cooldown(8)).toBeCloseTo(attackTime('paladin'), 10);
  });

  test("a caster's skill takes D2's points of its sources: Twister 10% a point of Tornado and Hurricane, at half", () => {
    expect(synergiesOf('twister')).toEqual([
      { from: 'tornado', perLevel: 100 },
      { from: 'hurricane', perLevel: 100 },
    ]);
    expect(synergiesOf('teeth').find((s) => s.from === 'boneSpear')?.perLevel).toBe(150);
  });

  test("Fissure grows with gear's +skills by its skills.txt columns", () => {
    expect(d2GearGrowth('eruption', false, 8, 8, 4, 4)).toBeGreaterThan(2);
  });
});
