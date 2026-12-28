// HOR-8155, HOR-8157's rule: another class's skill joins The Siege's boon pool only once it plays on another class's
// body and never reads art in what plays. Each vetted skill (siege/boons.ts VETTED_SKILLS) is worn as the boons' own
// charm (boonCharm: an oskill line, "+3 to Teleport") by a hero of every other class, before a little pack, and played
// for a few seconds in lockstep twice: with no art at all, and with every missile, summon and unit's art "loaded". The
// world's checksum (checksum.ts, what an online run's batches send) must be the same every frame, and the skill must
// have done something on that body: the world parts from the same hero's without the boon.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { castFor, castWorld, dummy, build } from './castWorld.ts';
import { checksum } from '../src/game/checksum.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { applyGear, gearTotals } from '../src/game/items.ts';
import { minionsOf } from '../src/game/minions.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { pickBoon, newBoons, boonCharm, ownerClass, VETTED_PASSIVES, VETTED_SKILLS } from '../src/game/siege/boons.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { PassiveId, SkillId, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];

afterEach(() => timeLockstep(false));

/** An Anim of every direction and frame a skill could ask of it. */
const anim = () => ({
  frames: Array.from({ length: 32 }, () => Array.from({ length: 16 }, () => Texture.WHITE)),
  directions: 32,
  framesPerDirection: 16,
  anchorX: 0.5,
  anchorY: 0.8,
  fps: 25,
  blend: 'normal',
});
/** Art for any name asked of it, as a page with all of it loaded. */
const everything = () => new Proxy({} as Record<string, unknown>, { get: (_, key) => (typeof key === 'string' ? anim() : undefined), has: () => true });

/** A hero of `cls` wearing the boons `held` (oskill lines by id), before a little pack. */
function boonWorld(cls: ClassName, held: Record<string, number>, withArt: boolean): World {
  useSimRandom(new SimRandom(17));
  const world = castWorld(cls, [dummy(60, 0), dummy(90, 30), dummy(90, -30), dummy(140, 10), dummy(-80, 40)]);
  for (const e of world.enemies) e.life = e.maxLife = 1e6;
  if (withArt) {
    world.art.missiles = everything() as never;
    world.art.summons = everything() as never;
    world.art.anims = everything() as never;
  }
  const boons = newBoons(cls);
  for (const [id, value] of Object.entries(held)) pickBoon(boons, { boon: { kind: VETTED_PASSIVES.includes(id as PassiveId) ? 'passive' : 'skill', id, cls: ownerClass(id)! } as never, rarity: 'rare', value });
  const charm = boonCharm(boons);
  if (charm) applyGear(world.player, gearTotals({}, [charm]), 1);
  return world;
}

/** Her boons' frames for `seconds`: her passives synced, then what the charm casts. The checksum each frame. */
function played(world: World, seconds: number) {
  const sums: string[] = [];
  castFor(world, build({}), seconds, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, 1 / 60);
    sums.push(JSON.stringify(checksum(w, { allies: minionsOf(w) })));
  });
  return sums;
}

describe("The Siege's boon skills play on every other class's body, and never by their art (HOR-8155, HOR-8157)", () => {
  for (const id of VETTED_SKILLS) {
    const owner = ownerClass(id)!;
    test(`${id} (the ${owner}'s) on every other class: the same frames with its art or without, and it plays`, () => {
      expect(owner).toBeTruthy();
      for (const cls of CLASSES.filter((c) => c !== owner)) {
        timeLockstep(true);
        const without = played(boonWorld(cls, { [id]: 3 }, false), 4);
        const withArt = played(boonWorld(cls, { [id]: 3 }, true), 4);
        expect(withArt, `${id} on the ${cls}`).toEqual(without);
        const bare = played(boonWorld(cls, {}, false), 4);
        expect(without, `${id} does something on the ${cls}`).not.toEqual(bare);
      }
    });
  }

  for (const id of VETTED_PASSIVES) {
    const owner = ownerClass(id)!;
    test(`${id} (the ${owner}'s passive) is held at its boon's levels on every other class`, () => {
      for (const cls of CLASSES.filter((c) => c !== owner)) {
        // Feral Rage and Lycanthropy work in a wereform: their boon comes only beside one (boons.ts NEEDS).
        const world = boonWorld(cls, { [id]: 2, ...(id === 'feralRage' || id === 'shapeShifting' ? { wearwolf: 3 } : {}) }, false);
        played(world, 0.5);
        expect(world.player.passiveLevels?.[id as PassiveId], `${id} on the ${cls}`).toBeGreaterThanOrEqual(2);
      }
    });
  }

  test('every vetted skill and passive is a kit skill or passive of another class (none of the hero\'s own)', () => {
    for (const id of [...VETTED_SKILLS, ...VETTED_PASSIVES] as (SkillId | PassiveId)[]) expect(ownerClass(id), id).not.toBeNull();
  });
});
