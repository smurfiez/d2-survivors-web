// HOR-6031, the owner (3 Nov): Battle Orders raises maximum mana as D2 1.14d's does. Its skills.txt row gives
// item_maxmana_percent and item_maxhp_percent the same calc (aurastatcalc1 and 2, ln34: Param3 35% and Param4 3% a
// level), both itemstatcost.txt op 11, so its mana's share is its life's. The mana share adds to gear's Increase Maximum
// Mana, the same stat (maxMana's percent). It used to raise life alone: a Sorceress with Call to Arms got its life and
// none of its mana, and her Energy Shield, which spends her D2 mana (Player.manaMax), held what it held without it.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { shieldMana } from '../src/game/classes/sorceress.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lentManaPercent, lentTotal } from '../src/game/life.ts';
import { heroMaxMana, maxMana } from '../src/game/mana.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** D2's skills.txt ln34 for Battle Orders at D2 level `l`: 35% and 3% a level. */
const d2Share = (l: number) => 35 + 3 * (l - 1);
/** D2's length at level `l` (ln12 in frames of 25), HOR-5845. */
const ordersLength = (l: number) => (750 + 250 * (l - 1)) / 25;

/** A sample Hell Sorceress: level 90, 135 Energy, a Harlequin Crest's 75 mana and a Stone of Jordan's 20%. */
const LEVEL = 90;
const ENERGY = 135;
const GEAR = { mana: 75, percent: 20 };

/** A hero of `cls` with no skills of her own, her gear's skills `gear`, Energy Shield's passive at 5 for a Sorceress. */
function hero(cls: ClassName, gear: Record<string, number>) {
  const world = castWorld(cls, [dummy(120, 0)]);
  world.player.level = LEVEL;
  world.player.gearSkills = gear;
  return world;
}

/** A frame of a run: her passives and her globe's maximum mana as Game keeps them, then what her gear casts. */
const frame = (w: World) => {
  syncPassives(w.player, w.player.cls === 'sorceress' ? { energyShield: 5 } : {});
  w.player.manaMax = heroMaxMana(w.player, ENERGY, GEAR);
  updateGearSkills(w, DT);
};

/** Her life's share from Battle Orders now: what it lends of the rest. */
const lifeShare = (w: World) => lentTotal(w.player) / (w.player.maxLife - lentTotal(w.player));

describe('Battle Orders raises maximum mana by its share, as D2 1.14d does (HOR-6031)', () => {
  test("a level 5 charge lends D2's 47% of her mana, as of her life", () => {
    const world = hero('sorceress', { 'charge:battleOrders:5': 60 });
    castFor(world, build({}), 2, frame);
    expect(lentManaPercent(world.player)).toBeCloseTo(d2Share(5), 6);
    expect(Math.abs(lifeShare(world) - d2Share(5) / 100)).toBeLessThan(0.01);
  });

  test("Call to Arms' +6 Battle Orders: the same share of her mana as of her life", () => {
    const world = hero('sorceress', { 'oskill:battleOrders': 6 });
    castFor(world, build({}), 2, frame);
    expect(lentManaPercent(world.player)).toBeGreaterThan(0);
    expect(Math.abs(lentManaPercent(world.player) / 100 - lifeShare(world))).toBeLessThan(0.01);
  });

  test("the globe's maximum takes it beside gear's Increase Maximum Mana, and her Energy Shield's pool grows with it", () => {
    const world = hero('sorceress', { 'charge:battleOrders:5': 60 });
    const before = maxMana('sorceress', LEVEL, ENERGY, GEAR);
    world.player.manaMax = before;
    world.shield = { mana: before, max: before };
    expect(shieldMana(world.player)).toBe(before);
    castFor(world, build({}), 2, frame);
    // D2's op 11: one sum of the two percents on her own mana, then gear's +Mana.
    const after = maxMana('sorceress', LEVEL, ENERGY, { mana: GEAR.mana, percent: GEAR.percent + d2Share(5) });
    expect(after).toBeGreaterThan(before * 1.3);
    expect(world.player.manaMax).toBe(after);
    expect(world.shield.max).toBe(after);
  });

  test('it goes when Battle Orders runs out, as its life does, and the pool holds no more than it can', () => {
    const world = hero('sorceress', { 'oskill:battleOrders': 1 });
    const before = maxMana('sorceress', LEVEL, ENERGY, GEAR);
    world.shield = { mana: before, max: before };
    let at = -1;
    castFor(world, build({}), 3, (w) => {
      frame(w);
      if (lentManaPercent(w.player) <= 0) return;
      at = w.time;
      return true;
    });
    expect(at).toBeGreaterThanOrEqual(0);
    world.player.gearSkills = {};
    castFor(world, build({}), at + ordersLength(1) - 0.5 - world.time, frame);
    expect(world.shield.max).toBeGreaterThan(before);
    castFor(world, build({}), at + ordersLength(1) + 0.5 - world.time, frame);
    expect(lentManaPercent(world.player)).toBe(0);
    expect(lentTotal(world.player)).toBe(0);
    expect(world.player.manaMax).toBe(before);
    expect(world.shield.max).toBe(before);
    expect(world.shield.mana).toBeLessThanOrEqual(before);
  });

  test("the Barbarian's own Battle Orders raises his mana by his life's share", () => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    castFor(world, build({ battleOrders: 1 }), 3, (w) => lentTotal(w.player) > 0);
    expect(lentManaPercent(world.player)).toBeGreaterThan(0);
    expect(Math.abs(lentManaPercent(world.player) / 100 - lifeShare(world))).toBeLessThan(0.01);
    const p = world.player;
    expect(heroMaxMana(p, 10, { mana: 0, percent: 0 })).toBeGreaterThan(maxMana('barbarian', p.level, 10));
  });
});
