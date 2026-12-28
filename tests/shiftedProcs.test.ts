// HOR-3247 (Druid, Hell): The Reaper's Toll's Aging was reported not to work as a werewolf.
// Aging is D2's Decrepify, Reaper's Toll's 33% on striking. D2 casts a weapon's procs from a shapeshifted Druid's blows
// as from any hero's, and so does the game since HOR-2107: this holds it so (not reproduced on 20261025.1 either).
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { isCursed } from '../src/game/afflictions.ts';
import type { World } from '../src/game/types.ts';

describe("a shapeshifted Druid's weapon procs (HOR-3247)", () => {
  for (const skill of ['wearwolf', 'fury', 'wearbear', 'maul'] as const) {
    test(`${skill}'s blows cast Reaper's Toll's Decrepify on the monster struck`, () => {
      const e = dummy(30, 0);
      const world = castWorld('druid', [e]);
      // Always, rather than 33%: whether it casts at all.
      world.player.gearSkills = { 'proc:hit:decrepify:1': 100 };
      castFor(world, build({ [skill]: 1 }), 2, (w: World) => void updateGearSkills(w, 1 / 60));
      expect(e.hits.length).toBeGreaterThan(0);
      expect(isCursed(world, e)).toBe(true);
    });
  }
});
