// Gear's +skills raise a skill's damage, never its recharge or how many it fires (HOR-901): the user's Amazon, Magic
// Arrow 8/8 with +17 from gear, fired 13 arrows a cast every 0.04 s. A damage skill now casts at its card level (D2's
// hard points), and gear's levels (soft points) multiply its damage by its own curve (skills.ts softScale).
import { describe, expect, test } from 'vitest';
import { build } from './castWorld.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { softScale, SKILLS } from '../src/game/skills.ts';

describe("gear's +skills on a damage skill", () => {
  const amazon = (bonus: number) => {
    const p = newPlayer('amazon', {} as HeroView);
    p.allSkills += bonus;
    return p;
  };

  test("Magic Arrow 8/8 with +17: the card's arrows and recharge, more damage an arrow", () => {
    const plain = shownDamage(amazon(0), build({ magicArrow: 8 }), { id: 'magicArrow', level: 8 })!;
    const geared = shownDamage(amazon(17), build({ magicArrow: 8 }), { id: 'magicArrow', level: 8 })!;
    expect(geared.level).toBe(25);
    expect(geared.hits).toBe(plain.hits);
    expect(geared.recharge).toBeCloseTo(plain.recharge!, 12);
    expect(geared.min).toBeGreaterThan(plain.min);
    // The rise is the skill's own damage curve from 8 to 25, nothing more.
    expect(geared.min / plain.min).toBeCloseTo(softScale(amazon(0), SKILLS.magicArrow, 8, 17), 6);
  });

  test('no bonus, or a skill without damage of its own, is untouched', () => {
    expect(softScale(amazon(0), SKILLS.magicArrow, 8, 0)).toBe(1);
    expect(softScale(amazon(0), { damage: undefined }, 5, 10)).toBe(1);
  });
});
