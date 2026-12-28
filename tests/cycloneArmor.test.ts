// Cyclone Armor by D2 1.14's skills.txt (HOR-5085): D2's absorb of fire, cold and lightning (aurastat bonearmor: 40 D2
// points, 12 more a level, +7% a hard point of Twister, Tornado and Hurricane), in his life's points, where it was
// resistance up to 50. It takes CYCLONE_SHARE of each such hit while it lasts (all of it, as D2's) and grows back whole
// in CYCLONE_REGROW seconds. A layer of absorbs.ts, so it goes with Energy Shield and Bone Armor from gear.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { takeHit } from '../src/game/combat.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { CYCLONE_REGROW, CYCLONE_SHARE, cycloneAbsorb } from '../src/game/classes/druid.ts';
import type { PassiveId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillState } from '../src/game/types.ts';

/** A hero of `cls` with `passives`, at 10,000 life and no resistance, in a world of her own. */
function heroWith(cls: ClassName, passives: Partial<Record<PassiveId, number>>, held: { id: string; level: number }[] = []) {
  const world = castWorld(cls, []);
  const p = world.player;
  p.level = 90;
  p.maxLife = p.life = 10000;
  syncPassives(p, passives);
  p.resist = {};
  world.held = held as SkillState[];
  return world;
}

/** What a hit of `amount` and `element` takes off her life. */
function hit(world: ReturnType<typeof heroWith>, amount: number, element: 'fire' | 'cold' | 'lightning' | 'poison' | 'magic' | null) {
  const before = world.player.life;
  takeHit(world, amount, element === null, element);
  const taken = before - world.player.life;
  world.player.life = before;
  return taken;
}

describe("Cyclone Armor absorbs fire, cold and lightning up to D2's pool (HOR-5085)", () => {
  test("its size is skills.txt's at the D2 level, the winds' synergy in", () => {
    expect(cycloneAbsorb(0)).toBe(0);
    expect(cycloneAbsorb(1)).toBe(40);
    expect(cycloneAbsorb(20)).toBe(268);
    // Twister, Tornado and Hurricane at their 20 each: +420%.
    expect(cycloneAbsorb(20, 60)).toBeCloseTo(268 * 5.2, 10);
  });

  test('it gives no resistance any more: fire, cold and lightning go through his resistances as they stand', () => {
    const world = castWorld('druid', []);
    const before = structuredClone(world.player.resist);
    syncPassives(world.player, { cycloneArmor: 5 });
    expect(world.player.resist).toEqual(before);
  });

  test('it takes its share of an elemental hit, the rest goes to his life, and it grows back whole in CYCLONE_REGROW seconds', () => {
    const world = heroWith('druid', { cycloneArmor: 5 });
    const pool = 268 * LIFE_SCALE;
    expect(hit(world, 400, 'fire')).toBeCloseTo(400 * (1 - CYCLONE_SHARE), 6);
    // What the first took is gone: the rest of its 536 takes as much of the next 1,000.
    expect(hit(world, 1000, 'lightning')).toBeCloseTo(1000 - (pool - 400 * CYCLONE_SHARE), 6);
    // Spent: a cold hit goes through whole, until half the regrowth time brings half the pool back.
    expect(hit(world, 1000, 'cold')).toBeCloseTo(1000, 6);
    world.time += CYCLONE_REGROW / 2;
    expect(hit(world, 2000, 'cold')).toBeCloseTo(2000 - pool / 2, 6);
  });

  test('poison, magic and physical hits go past it', () => {
    const world = heroWith('druid', { cycloneArmor: 5 });
    const bare = heroWith('druid', {});
    for (const element of ['poison', 'magic', null] as const) expect(hit(world, 500, element)).toBeCloseTo(hit(bare, 500, element), 6);
  });

  test("the winds' synergy is their hard points: Twister learned, and its whole 20 once Tornado or Hurricane is held", () => {
    // Twister at 4 of its 8 is D2's 10: +70%.
    const half = heroWith('druid', { cycloneArmor: 5 }, [{ id: 'twister', level: 4 }]);
    expect(hit(half, 1e6, 'fire')).toBeCloseTo(1e6 - 268 * 1.7 * LIFE_SCALE, 4);
    // Hurricane held: Twister and Tornado count their whole 20 too, 60 points in all.
    const all = heroWith('druid', { cycloneArmor: 5 }, [{ id: 'twister', level: 2 }, { id: 'hurricane', level: 1 }]);
    expect(hit(all, 1e6, 'fire')).toBeCloseTo(1e6 - 268 * 5.2 * LIFE_SCALE, 4);
  });

  test("gear's +skills raise its own level", () => {
    const world = heroWith('druid', { cycloneArmor: 5 });
    world.player.allSkills = 3;
    syncPassives(world.player, { cycloneArmor: 5 });
    world.player.resist = {};
    // Cyclone Armor at 8 is D2's 32: 412 points.
    expect(hit(world, 1e6, 'fire')).toBeCloseTo(1e6 - 412 * LIFE_SCALE, 4);
  });

  test("on a Sorceress from gear it goes with her Energy Shield, each taking from what's left", () => {
    const both = heroWith('sorceress', { energyShield: 5, cycloneArmor: 5 });
    both.shield = { mana: 1000, max: 1000 };
    // The shield takes 1,500 of the 2,000 fire, Cyclone Armor its share of the 500 left.
    expect(hit(both, 2000, 'fire')).toBeCloseTo(500 * (1 - CYCLONE_SHARE), 6);
    syncPassives(both.player, {});
    expect(both.player.absorbHit).toBeUndefined();
  });
});
