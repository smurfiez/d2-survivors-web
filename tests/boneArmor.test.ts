// Bone Armor's bone (HOR-4164, HOR-5201): D2's absorb (skills.txt Bone Armor: 20 D2 points, 10 more a level, 15 more a
// hard point of Bone Wall and of Bone Prison), in his life's points, takes all of a physical hit before his life does,
// none of an element's, and grows back whole in BONE_REGROW seconds; its physical Damage Reduced stays. A layer of
// absorbs.ts, so it goes with Energy Shield and behind Bloodbond.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { physicalTaken, takeHit } from '../src/game/combat.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { BONE_REGROW, boneArmorAbsorb } from '../src/game/classes/necromancer.ts';
import type { PassiveId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

/** A hero of `cls` with `passives`, at 4,000 life, in a world of her own. */
function heroWith(cls: ClassName, passives: Partial<Record<PassiveId, number>>) {
  const world = castWorld(cls, []);
  const p = world.player;
  p.level = 90;
  p.maxLife = p.life = 4000;
  syncPassives(p, passives);
  return world;
}

/** What a physical blow of `blow` leaves of itself through his Damage Reduced. */
const reduced = (world: ReturnType<typeof heroWith>, blow: number) => blow * physicalTaken(world.player);

describe("Bone Armor's bone soaks physical hits whole, as D2's (HOR-5201)", () => {
  test("its size is skills.txt's at the D2 level, 15 points a D2 level of Bone Wall and Bone Prison", () => {
    expect(boneArmorAbsorb(1)).toBe(20);
    expect(boneArmorAbsorb(20)).toBe(210);
    // Bone Wall's 20 points, then Bone Prison's 20 too.
    expect(boneArmorAbsorb(20, 20)).toBe(510);
    expect(boneArmorAbsorb(20, 40)).toBe(810);
  });

  test('the bone takes all of a physical hit till spent, the rest goes to his life, and it grows back whole in BONE_REGROW seconds', () => {
    const world = heroWith('necromancer', { boneArmor: 5, boneWall: 5 });
    const bone = 510 * LIFE_SCALE;
    const blow = reduced(world, 600);
    takeHit(world, 600, true, null);
    expect(world.player.life).toBeCloseTo(4000, 6);
    // The next takes what's left of it, his life the rest.
    takeHit(world, 2000, true, null);
    expect(world.player.life).toBeCloseTo(4000 - (reduced(world, 2000) - (bone - blow)), 6);
    // Half the regrowth time: half the bone back.
    world.time += BONE_REGROW / 2;
    world.player.life = 4000;
    takeHit(world, 4000, true, null);
    expect(world.player.life).toBeCloseTo(4000 - (reduced(world, 4000) - bone / 2), 6);
  });

  test('fire, cold, lightning, poison and magic pass it by', () => {
    const world = heroWith('necromancer', { boneArmor: 5, boneWall: 5 });
    for (const element of ['fire', 'cold', 'lightning', 'poison', 'magic'] as const) {
      world.player.life = 4000;
      takeHit(world, 500, false, element);
      expect(world.player.life).toBeLessThan(4000);
    }
    // And the bone is whole after them all: a physical hit under it touches no life.
    world.player.life = 4000;
    takeHit(world, 1000, true, null);
    expect(world.player.life).toBeCloseTo(4000, 6);
  });

  test("Bone Wall's synergy is its hard points': gear's +skills raise the bone's own level alone", () => {
    const learned = heroWith('necromancer', { boneArmor: 5, boneWall: 5 });
    takeHit(learned, 10000, true, null);
    const geared = heroWith('necromancer', { boneArmor: 5, boneWall: 5 });
    geared.player.allSkills = 3;
    syncPassives(geared.player, { boneArmor: 5, boneWall: 5 });
    takeHit(geared, 10000, true, null);
    // Bone Armor at 8 is D2's 32: 330 points, and Bone Wall's 20 hard points' 300.
    expect(reduced(geared, 10000) - (4000 - geared.player.life)).toBeCloseTo((330 + 300) * LIFE_SCALE, 6);
    expect(reduced(learned, 10000) - (4000 - learned.player.life)).toBeCloseTo((210 + 300) * LIFE_SCALE, 6);
  });

  test("Bone Prison's levels he holds add theirs", () => {
    const world = heroWith('necromancer', { boneArmor: 5 });
    world.held = [{ id: 'bonePrison', level: 8 } as NonNullable<typeof world.held>[number]];
    takeHit(world, 10000, true, null);
    expect(reduced(world, 10000) - (4000 - world.player.life)).toBeCloseTo((210 + 300) * LIFE_SCALE, 6);
  });

  test("on a Sorceress from gear it goes with her Energy Shield, each taking from what's left", () => {
    const shield = heroWith('sorceress', { energyShield: 5 });
    shield.shield = { mana: 1000, max: 1000 };
    takeHit(shield, 2000, true, null);
    const both = heroWith('sorceress', { energyShield: 5, boneArmor: 5 });
    both.shield = { mana: 1000, max: 1000 };
    takeHit(both, 2000, true, null);
    const left = 4000 - shield.player.life;
    expect(left).toBeGreaterThan(0);
    // The bone at level 5 with no Bone Wall (420) and the shield each take from what the other left: at least the bone's
    // more than the shield alone.
    expect(4000 - both.player.life).toBeLessThanOrEqual(Math.max(0, left - 210 * LIFE_SCALE) + 1e-6);
    // Without them, nothing is left taking a share.
    syncPassives(both.player, {});
    expect(both.player.absorbHit).toBeUndefined();
  });
});
