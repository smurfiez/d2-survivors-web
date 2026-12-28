// HOR-6270: Spirit of Barbs sent a melee blow on the hero back as thorns, but none from a blow on her summons. D2
// 1.14's Barbs Aura (skills.txt aurafilter 65795) reaches allied monsters, her summons and her Decoy included: a monster
// whose melee blow lands on one takes the aura's share back, as it does from her. Gear's Barbs (Wisp Projector, a
// ring of Barbs) on any class, and a Druid's own.
import { drawFrom } from './random.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { thornsOnStruck } from '../src/game/minions.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
/** A ring of Barbs: Wisp Projector's level 7 Spirit of Barbs alone. */
const BARBS_RING = { 'charge:spiritOfBarbs:7': 11 };

/** A hero of `cls` wearing `gear` and holding `skills`, played a while as a run plays her, a monster beside her. */
function wear(cls: ClassName, gear: Record<string, number> | undefined, skills: Parameters<typeof build>[0] = {}) {
  const striker = dummy(20, 0);
  const world = castWorld(cls, [striker]);
  world.player.gearSkills = gear && { ...gear };
  castFor(world, build(skills), 3, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  return { world, striker };
}

/** What `striker` takes back from `hit`, every roll held off (thorns from the hero roll her crits). */
function taken(striker: Dummy, hit: () => void) {
  const before = striker.hits.length;
  const roll = drawFrom(Math.random).mockReturnValue(0.999999);
  try {
    hit();
  } finally {
    roll.mockRestore();
  }
  return striker.hits.slice(before).reduce((a, b) => a + b, 0);
}

/** A melee blow of 100 on one of her summons (minions.ts struck, the Decoy's too), with no aura of a Paladin's on it. */
const onSummon = (world: World, striker: Dummy) => taken(striker, () => thornsOnStruck(world, {}, 100, striker, 'melee'));
/** The same blow on her. */
const onHer = (world: World, striker: Dummy) => taken(striker, () => world.player.avoidHit!(world, 100, striker as never));

describe("Spirit of Barbs reaches her summons, as D2's aura does (HOR-6270)", () => {
  test.each(['paladin', 'amazon', 'barbarian'] as ClassName[])("%s with a ring of Barbs: a melee blow on a summon comes back as one on her does", (cls) => {
    const { world, striker } = wear(cls, BARBS_RING);
    const back = onSummon(world, striker);
    expect(back).toBeGreaterThan(0);
    expect(back).toBeCloseTo(onHer(world, striker), 6);
  });

  test("a Druid's own Spirit of Barbs too", () => {
    const { world, striker } = wear('druid', undefined, { spiritOfBarbs: 8 });
    const back = onSummon(world, striker);
    expect(back).toBeGreaterThan(0);
    expect(back).toBeCloseTo(onHer(world, striker), 6);
  });

  test("a missile's hit on a summon sends none back, nor a blow with no Barbs worn", () => {
    const { world, striker } = wear('paladin', BARBS_RING);
    expect(taken(striker, () => thornsOnStruck(world, {}, 100, striker, 'missile'))).toBe(0);
    const bare = wear('necromancer', undefined);
    expect(onSummon(bare.world, bare.striker)).toBe(0);
  });
});
