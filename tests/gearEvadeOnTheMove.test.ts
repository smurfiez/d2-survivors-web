// Gear's Evade on another class (HOR-8972): Hysteria's "+6 to Evade" (an oskill, D2R 2.6's Hustle armor) gives a
// Barbarian or a Paladin Evade at 6, and D2 rolls it for each blow or missile while he walks or runs. Whether he's on
// the move is kept by the Amazon's per-frame upkeep, which ran for gear's Slow Missiles and Redemption alone, so on any
// class but hers the Evade line never slipped a hit.
import { expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { dmShare, type ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
const HITS = 4000;

/** The share of `HITS` blows a hero of `cls` wearing "+6 to Evade" slips, walking or standing for the last frames. */
function slipped(cls: ClassName, walking: boolean) {
  const world = castWorld(cls, [dummy(400, 0)]);
  world.player.gearSkills = { 'oskill:evade': 6 };
  castFor(world, build({}), 0.5, (w) => {
    if (walking) w.player.x += 3;
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  let slips = 0;
  for (let i = 0; i < HITS; i++) if (world.player.avoidHit?.(world, 100)) slips++;
  return slips / HITS;
}

test.each(['barbarian', 'paladin'] as const)("Hysteria's +6 Evade slips D2's share of a walking %s's blows", (cls) => {
  expect(slipped(cls, true)).toBeCloseTo(dmShare(10, 65)(6), 1);
});

test("Hysteria's +6 Evade slips nothing while the Barbarian stands (Evade is D2's on the move alone)", () => {
  expect(slipped('barbarian', false)).toBe(0);
});
