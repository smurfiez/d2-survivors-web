// HOR-9192: her own Chain Lightning hits D2's count (skills.txt Chain Lightning calc1 ln34 / 5, Param3 26 and Param4 1:
// floor((25 + level) / 5)) at D2's level 20, which her card stands for, plus gear's +skills as D2's soft points: 9, then
// one more for every 5 levels. It held 8 at every level. An item's keeps D2's count at its own level (gearChainJumps).
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { newPlayer } from '../src/game/player.ts';
import { chainJumps, gearChainJumps } from '../src/game/classes/sorceress.ts';
import type { HeroView } from '../src/game/heroView.ts';

describe("her Chain Lightning's jumps grow with gear's +skills, as D2's hits", () => {
  test("D2's 9 at the card, then one more for every 5 levels gear adds", () => {
    expect([0, 4, 5, 10, 40, 184].map(chainJumps)).toEqual([9, 9, 10, 11, 17, 45]);
  });

  test("it is D2's own count at level 20 plus gear's levels, an item's at the same D2 level", () => {
    for (const bonus of [0, 5, 24, 100, 210]) expect(chainJumps(bonus)).toBe(gearChainJumps(20 + bonus));
  });

  test("the character screen counts the jumps at her +skills", () => {
    const p = newPlayer('sorceress', {} as HeroView);
    const at = () => SKILLS.chainLightning.damage!({ player: p, synergy: 1 }, 1);
    const bare = at();
    expect(bare.around).toBeCloseTo(2 * 8 * bare.min, 3);
    p.allSkills += 40;
    const raised = at();
    expect(raised.around! / raised.min).toBeCloseTo(2 * (chainJumps(40) - 1), 3);
  });
});
