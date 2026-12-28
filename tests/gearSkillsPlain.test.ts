// HOR-5261, the owner (1 Nov): "items that give skills should give that skill and only that skill at that level to the
// player. not the full evolutionable version." A skill an item casts is D2's at the item's level, with none of what our
// evolution carries from its base and none of the hero's options; the class's own casts of the same skills are as they
// were. Wisp Projector's Heart of Wolverine and Spirit of Barbs gave any class a maxed Oak Sage's life, about +125%.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, slain, SKILLS } from './castWorld.ts';
import { gearSpiritBoon, oakLife, spiritBoon } from '../src/game/classes/druid.ts';
import { gearOrdersLife } from '../src/game/classes/barbarian.ts';
import { evolvedScale, type ClassName } from '../src/game/classes/kit.ts';
import { gearSource } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import { minionsOf } from '../src/game/minions.ts';
import { modOf } from '../src/game/skillMods.ts';
import type { Player, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** A hero of `cls` with no skills of his own, wearing gear that casts `gear`, played `seconds` as a run's frame plays him. */
function wear(cls: ClassName, gear: Record<string, number>, seconds = 3, world = castWorld(cls, [dummy(120, 0)])) {
  world.player.gearSkills = gear;
  castFor(world, build({}), seconds, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  return world;
}

/** His life without what skills lend him for now. */
const own = (p: Player) => p.maxLife - lentTotal(p);

describe("Wisp Projector's spirits give D2's at the ring's level and nothing more (HOR-5261)", () => {
  test('a Paladin wearing its Heart of Wolverine or Spirit of Barbs charge gets no life from it', () => {
    for (const charge of ['charge:heartOfWolverine:5', 'charge:spiritOfBarbs:7']) {
      const { player } = wear('paladin', { [charge]: 13 });
      expect(lentTotal(player)).toBe(0);
      expect(player.maxLife).toBe(own(player));
    }
  });

  test("its Oak Sage charge lends D2's level 2 Oak Sage, +35%", () => {
    const { player } = wear('paladin', { 'charge:oakSage:2': 15 });
    expect(player.maxLife).toBe(own(player) + Math.round(own(player) * 0.35));
  });

  test("a gear Heart of Wolverine is D2's damage and Attack Rating at its level, a gear Barbs D2's thorns alone", () => {
    const world = castWorld('paladin', []);
    const heart = spiritBoon(world, { spirit: { kind: 'heartOfWolverine', level: 1, gear: true, d2: 5 } });
    expect(heart).toEqual({ life: 0, damage: 0.48, rating: 0.53, thorns: 0 });
    expect(heart).toEqual(gearSpiritBoon('heartOfWolverine', 5));
    const barbs = spiritBoon(world, { spirit: { kind: 'spiritOfBarbs', level: 1, gear: true, d2: 7 } });
    expect(barbs.life).toBe(0);
    expect(barbs.damage).toBe(0);
    expect(barbs.rating).toBe(0);
    expect(barbs.thorns).toBeCloseTo(1.1, 9);
  });

  test("the Druid's own Heart of Wolverine and Barbs still carry a maxed Oak Sage's life", () => {
    const world = castWorld('druid', []);
    for (const kind of ['heartOfWolverine', 'spiritOfBarbs'] as const) {
      expect(spiritBoon(world, { spirit: { kind, level: 1 } }).life).toBeCloseTo(oakLife(8), 9);
    }
  });

  test("a gear Barbs takes none of the Druid's options: Thorn Nova keeps nothing, the striker is hurt at once", () => {
    const striker = dummy(20, 0);
    const world = castWorld('druid', [striker]);
    for (const e of world.enemies) world.grid.insert(e);
    world.player.skillMods = { spiritOfBarbs: 'thornNova' };
    world.source = gearSource('spiritOfBarbs');
    world.castD2 = 7;
    expect(SKILLS.spiritOfBarbs.cast(world, 1)).toBe(true);
    world.source = null;
    world.castD2 = undefined;
    world.player.avoidHit!(world, 100, striker as never);
    expect(striker.hits.length).toBe(1);
  });

  test("the skill strip reads a gear spirit's D2 numbers", () => {
    expect(SKILLS.heartOfWolverine.gearDescribe?.(5)).toBe("It adds +48% damage to your and your summons' blows and +53% Attack Rating.");
    expect(SKILLS.spiritOfBarbs.gearDescribe?.(7)).toBe('Monsters whose blows land on you take 110% of the damage back.');
    expect(SKILLS.oakSage.gearDescribe?.(2)).toBe('The Oak Sage follows you, adding 35% maximum life.');
  });
});

describe("a gear skill takes none of the hero's options (HOR-5261)", () => {
  test('what a gear skill deals reads no option, her own cast of it still does', () => {
    const { player } = castWorld('sorceress', []);
    player.skillMods = { chainLightning: 'fireArc' };
    expect(modOf(player, 'chainLightning')?.id).toBe('fireArc');
    expect(modOf(player, gearSource('chainLightning'))).toBeNull();
  });
});

describe("Call to Arms' Battle Orders and Battle Command are D2's (HOR-5261)", () => {
  // HOR-5884, the owner: a "+N" line is N of this game's levels, the class's own skill there; a charge's is D2's.
  test("a Paladin's +6 Battle Orders from it lends the Barbarian's own life at 6, with none of Shout's guard", () => {
    const world = wear('paladin', { 'oskill:battleOrders': 6 }, 2);
    const p = world.player;
    expect(lentTotal(p)).toBe(Math.round(own(p) * 0.35 * evolvedScale('battleOrders', 6 + Math.max(0, p.allSkills))));
    expect(p.damageReduced ?? 0).toBe(0);
  });

  test("a level 6 charge of it lends D2's life at 6, with none of Shout's guard", () => {
    const world = wear('paladin', { 'charge:battleOrders:6': 60 }, 2);
    const p = world.player;
    expect(lentTotal(p)).toBe(Math.round(own(p) * gearOrdersLife(6)));
    expect(p.damageReduced ?? 0).toBe(0);
  });

  test("D2's Battle Orders is +35% life and 3% a level", () => {
    expect(gearOrdersLife(1)).toBeCloseTo(0.35, 9);
    expect(gearOrdersLife(6)).toBeCloseTo(0.5, 9);
    expect(gearOrdersLife(20)).toBeCloseTo(0.92, 9);
  });

  test('its Battle Command gives +1 to all skills and no Battle Orders', () => {
    const world = wear('paladin', { 'oskill:battleCommand': 1 }, 2);
    expect(world.player.allSkills).toBe(1);
    expect(lentTotal(world.player)).toBe(0);
  });

  test("a Barbarian's own Battle Orders is as it was: +35% life at its one level, more with his +all skills", () => {
    const lent = (allSkills: number) => {
      const world = castWorld('barbarian', [dummy(60, 0)]);
      world.player.allSkills = allSkills;
      castFor(world, build({ battleOrders: 1 }), 1);
      return lentTotal(world.player) / own(world.player);
    };
    expect(lent(0)).toBeCloseTo(0.35, 2);
    expect(lent(5)).toBeGreaterThan(gearOrdersLife(6));
  });
});

describe("gear's summons raise D2's skill alone (HOR-5261)", () => {
  const cast = (world: World, id: 'revive' | 'summonGrizzly' | 'summonSpiritWolf', gear: boolean) => {
    world.source = gear ? gearSource(id) : null;
    world.castD2 = gear ? 8 : undefined;
    const fired = SKILLS[id].cast(world, 1);
    world.source = null;
    world.castD2 = undefined;
    return fired;
  };

  test("Eternity's Revive raises a slain monster and none of Raise Skeleton's army; the Necromancer's own raises both", () => {
    const gear = castWorld('paladin', [slain(40, 0, 100)]);
    cast(gear, 'revive', true);
    expect(minionsOf(gear, 'skeleton')).toHaveLength(0);
    const own = castWorld('necromancer', [slain(40, 0, 100)]);
    cast(own, 'revive', false);
    expect(minionsOf(own, 'skeleton').length).toBeGreaterThan(0);
  });

  test("Beast's Summon Grizzly raises the grizzly alone; the Druid's own brings the wolves and ravens", () => {
    const gear = castWorld('paladin', []);
    expect(cast(gear, 'summonGrizzly', true)).toBe(true);
    expect(['grizzly', 'direWolf', 'spiritWolf', 'raven'].map((g) => minionsOf(gear, g).length)).toEqual([1, 0, 0, 0]);
    const own = castWorld('druid', []);
    expect(cast(own, 'summonGrizzly', false)).toBe(true);
    for (const g of ['grizzly', 'direWolf', 'spiritWolf', 'raven']) expect(minionsOf(own, g).length).toBeGreaterThan(0);
  });

  test("Crescent Moon's Spirit Wolf never takes the place of the Druid's own wolves", () => {
    const world = castWorld('druid', []);
    expect(cast(world, 'summonSpiritWolf', false)).toBe(true);
    const his = minionsOf(world, 'spiritWolf').slice();
    cast(world, 'summonSpiritWolf', true);
    expect(minionsOf(world, 'spiritWolf').filter((m) => !m.dying)).toEqual(his);
  });
});
