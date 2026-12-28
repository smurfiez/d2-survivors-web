// The Paladin's defensive kit by skills.txt (HOR-176): Holy Shield, the resist auras, Salvation, Prayer and Vigor at the
// D2 level a level here is worth, and D2's resistance cap over gear's and the auras' together.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { resisted } from '../src/game/combat.ts';
import type { Player } from '../src/game/types.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { holdsSacrifice } from '../src/game/classes/paladin.ts';

const paladin = () => ({ cls: 'paladin', regen: 0, speed: 100, damageTaken: 1, allSkills: 0, treeSkills: [0, 0, 0] }) as unknown as Player;
/** A Paladin with `id` taken `levels` times. */
function withAura(id: 'resistFire' | 'salvation' | 'prayer' | 'vigor', levels: number) {
  const p = paladin();
  PASSIVES[id].apply(p, levels, 0);
  return p;
}

describe("the Paladin's defensive kit is D2's (HOR-176)", () => {
  test("Resist Fire: dm34's 35% to 150% at D2's 4 to 20 points, and +1% to the maximum a point", () => {
    expect(withAura('resistFire', 1).resist?.fire).toBe(85);
    expect(withAura('resistFire', 1).maxResist?.fire).toBe(4);
    expect(withAura('resistFire', 5).resist?.fire).toBe(131);
    expect(withAura('resistFire', 5).maxResist?.fire).toBe(20);
    // Held to 75% plus its +4%: 79% of a fire hit gone.
    expect(resisted(withAura('resistFire', 1), 'fire')).toBeCloseTo(0.21);
    expect(resisted(withAura('resistFire', 5), 'fire')).toBeCloseTo(0.05);
  });

  test('Salvation: dm34 50% to 120% to all three, without raising their maximum', () => {
    const p = withAura('salvation', 1);
    expect([p.resist?.fire, p.resist?.cold, p.resist?.lightning]).toEqual([80, 80, 80]);
    expect(resisted(p, 'cold')).toBeCloseTo(0.25);
  });

  test("gear's resistance and an aura's add up before the cap, as D2's do", () => {
    const p = { ...paladin(), resist: { fire: 40 } } as Player;
    expect(resisted(p, 'fire')).toBeCloseTo(0.6);
    p.resist!.fire! += 30;
    expect(resisted(p, 'fire')).toBeCloseTo(0.3);
    p.resist!.fire! += 30;
    expect(resisted(p, 'fire')).toBeCloseTo(0.25);
    p.maxResist = { fire: 30 };
    expect(resisted(p, 'fire')).toBeCloseTo(0.05);
    expect(resisted(p, 'cold')).toBe(1);
  });

  test("Prayer heals D2's 2 at its first point, +1 a point, every 2 s: twice that in life a second here", () => {
    expect(withAura('prayer', 1).regen).toBe(5);
    expect(withAura('prayer', 3).regen).toBe(13);
    expect(withAura('prayer', 5).regen).toBe(25);
  });

  test('Vigor: dm56 7% to 50% faster', () => {
    expect(withAura('vigor', 1).speed).toBeCloseTo(125);
    expect(withAura('vigor', 5).speed).toBeCloseTo(143);
  });

  test("Holy Shield: 30 s and 25 more a point, dm56's 10% to 40% Chance to Block, 25% Defense and 15% a point", () => {
    expect(SKILLS.holyShield.describe(1)).toBe(
      'For 80s your shield has +20% Chance to Block and +55% Defense, and smites what you block for 15. Smite hits harder.',
    );
    expect(SKILLS.holyShield.describe(8)).toMatch(/^For 505s your shield has \+35% Chance to Block and \+310% Defense,/);
  });
});

describe('Sacrifice holds back when he is low (HOR-182)', () => {
  test('it swings above 40% life and holds below', () => {
    expect(holdsSacrifice(400, 1000)).toBe(false);
    expect(holdsSacrifice(399, 1000)).toBe(true);
    expect(holdsSacrifice(1000, 1000)).toBe(false);
  });
});
