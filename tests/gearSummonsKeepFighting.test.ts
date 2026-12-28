// HOR-7679 (Discord, with a video): a hero who took off the gear that raised summons of another class (a Sorceress's
// Summon Spirit Wolf charges) left them standing frozen where they were, never moving or biting again, yet each still a
// body monsters went for (summonBodies.ts, HOR-5200): a way to gather a pack anywhere. Only the lent class's update ran
// them (minions.ts updateMinions). D2's pet is its own unit: the item off, it fights on till it falls.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

afterEach(() => vi.restoreAllMocks());

/** `seconds` of a run's frames for `world`'s hero, wearing what her gearSkills hold now. */
function play(world: World, seconds: number) {
  castFor(world, build({}), seconds, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
}

describe('summons raised by gear fight on once it comes off (HOR-7679)', () => {
  test("a Sorceress's spirit wolves from charges walk and bite after the item is taken off", () => {
    const target = dummy(120, 0);
    const world = castWorld('sorceress', [target]);
    world.player.gearSkills = { 'charge:summonSpiritWolf:18': 30 };
    play(world, 3);
    const wolves = minionsOf(world, 'spiritWolf');
    expect(wolves.length).toBeGreaterThan(0);

    // The item off, and the monster elsewhere: they go after it and bite it.
    world.player.gearSkills = {};
    target.x = -150;
    target.y = 90;
    const was = wolves.map((w) => ({ x: w.x, y: w.y }));
    const bitten = target.hits.length;
    play(world, 4);
    expect(minionsOf(world, 'spiritWolf').length).toBe(wolves.length);
    expect(wolves.some((w, i) => Math.hypot(w.x - was[i].x, w.y - was[i].y) > 50)).toBe(true);
    expect(target.hits.length).toBeGreaterThan(bitten);
  });
});
