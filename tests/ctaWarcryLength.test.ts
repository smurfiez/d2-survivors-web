// HOR-5845, the owner (3 Nov): a warcry an item casts lasts D2 1.14d's length at the item's level (skills.txt
// auralencalc ln12, in frames of 25), so a Call to Arms in the set put away keeps its warcries after the swap back, as
// D2's does. Each failed on the code before it:
//  - Battle Orders from an item lasted 13 s, his own autocast's rhythm, whatever its level: gone right after the swap.
//  - Battle Command from an item gave +1 to all skills for good: one cast from set II kept it after the swap back, and
//    after the item came off.
//  - Battle Cry's curse from an item lasted his own 4 s and 0.5 s a level.
// His own warcries are unchanged: Battle Orders 13 s renewed every 12, Battle Command's +1 his once he has it.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** D2's lengths in seconds at D2 level `l`: skills.txt auralencalc, ln12 with Param1 and Param2, over 25 frames. */
const ordersLength = (l: number) => (750 + 250 * (l - 1)) / 25;
const commandLength = (l: number) => (125 + 250 * (l - 1)) / 25;
const cryLength = (l: number) => (300 + 60 * (l - 1)) / 25;

/** A hero of `cls` with no skills of her own, her gear's skills `gear`. */
function hero(cls: ClassName, gear: Record<string, number>, enemies: Dummy[] = [dummy(120, 0)]) {
  const world = castWorld(cls, enemies);
  world.player.gearSkills = gear;
  return world;
}

/** A frame of a run for her gear: her passives synced, then what it casts. */
const frame = (w: World) => {
  syncPassives(w.player, {});
  updateGearSkills(w, DT);
};

/**
 * Plays her gear until `up` says its warcry is on her, then swaps it away (the set put away): nothing casts it again.
 * The run's time it went up.
 */
function castThenSwap(world: World, up: (w: World) => boolean) {
  let at = -1;
  castFor(world, build({}), 3, (w) => {
    frame(w);
    if (!up(w)) return;
    at = w.time;
    return true;
  });
  expect(at).toBeGreaterThanOrEqual(0);
  world.player.gearSkills = {};
  return at;
}

/** Plays on, nothing learned, until the run's time `t`. */
const playUntil = (world: World, t: number) => castFor(world, build({}), t - world.time, frame);

describe("an item's warcries last D2's length at its level after the swap back (HOR-5845)", () => {
  test.each([
    ["Call to Arms' +6 Battle Orders: D2's level 6, 80 s", { 'oskill:battleOrders': 6 }, 6],
    ["Call to Arms' +1 Battle Orders: 30 s", { 'oskill:battleOrders': 1 }, 1],
    ["A level 5 charge of Battle Orders: 70 s", { 'charge:battleOrders:5': 60 }, 5],
  ])('%s', (_, gear, l) => {
    const world = hero('sorceress', gear);
    const at = castThenSwap(world, (w) => lentTotal(w.player) > 0);
    playUntil(world, at + ordersLength(l) - 0.5);
    expect(lentTotal(world.player)).toBeGreaterThan(0);
    playUntil(world, at + ordersLength(l) + 0.5);
    expect(lentTotal(world.player)).toBe(0);
  });

  test("Call to Arms' +6 Battle Command: +1 to all skills for D2's level 6, 55 s, then none", () => {
    const world = hero('necromancer', { 'oskill:battleCommand': 6 });
    const at = castThenSwap(world, (w) => w.player.allSkills === 1);
    playUntil(world, at + commandLength(6) - 0.5);
    expect(world.player.allSkills).toBe(1);
    playUntil(world, at + commandLength(6) + 0.5);
    expect(world.player.allSkills).toBe(0);
  });

  test("Battle Command cast again while it's up gives +1, never +2", () => {
    const world = hero('necromancer', { 'oskill:battleCommand': 2 });
    castFor(world, build({}), 40, frame);
    expect(world.player.allSkills).toBe(1);
  });

  test("Call to Arms' +4 Battle Cry: its curse for D2's level 4, 19.2 s", () => {
    const target = dummy(60, 0);
    const world = hero('amazon', { 'oskill:battleCry': 4 }, [target]);
    const at = castThenSwap(world, () => (target.damageTaken ?? 1) > 1);
    playUntil(world, at + cryLength(4) - 0.3);
    expect(target.damageTaken).toBeGreaterThan(1);
    playUntil(world, at + cryLength(4) + 0.3);
    expect(target.damageTaken).toBe(1);
  });
});

// HOR-6271: on a Barbarian, Call to Arms' "+N to Battle Orders" is levels on his own Battle Orders or Battle Command
// (gearSkills.ts: a line on his own class's skill he holds), so it never cast as the item's: his own cast lasted 13 s,
// and with his Battle Command rested it wore off about 10 s after the swap at level 23. D2's Battle Orders at that level
// lasts its length there, swapped away or not.
describe("his own Orders cast with Call to Arms' +N Battle Orders on last D2's length at the line's level (HOR-6271)", () => {
  test.each([
    ['Battle Command, rested after the swap', 'battleCommand'],
    ['Battle Orders', 'battleOrders'],
  ] as const)('%s', (_, skill) => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    // As a worn Call to Arms' +6 Battle Orders sets it on him (items.ts applyGear): levels on his own, and the oskill.
    world.player.skillLevels = { battleOrders: 6 };
    world.player.gearSkills = { 'oskill:battleOrders': 6 };
    let at = -1;
    castFor(world, build({ [skill]: 1 }), 3, (w) => {
      if (lentTotal(w.player) <= 0) return;
      at = w.time;
      return true;
    });
    expect(at).toBeGreaterThanOrEqual(0);
    // The set put away, and nothing of his cast again.
    world.player.skillLevels = {};
    world.player.gearSkills = {};
    castFor(world, build({}), at + ordersLength(6) - 0.5 - world.time);
    expect(lentTotal(world.player)).toBeGreaterThan(0);
    castFor(world, build({}), at + ordersLength(6) + 0.5 - world.time);
    expect(lentTotal(world.player)).toBe(0);
  });

  test("a Barbarian-only +3 Battle Orders (a class helm's) is his own levels: his Orders keep their 13 s", () => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    world.player.skillLevels = { battleOrders: 3 };
    let at = -1;
    castFor(world, build({ battleOrders: 1 }), 3, (w) => {
      if (lentTotal(w.player) <= 0) return;
      at = w.time;
      return true;
    });
    castFor(world, build({}), at + 13.5 - world.time);
    expect(lentTotal(world.player)).toBe(0);
  });
});

describe("his own warcries keep their rhythm (HOR-5845)", () => {
  test('his own Battle Orders lasts 13 s, renewed every 12', () => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    let at = -1;
    castFor(world, build({ battleOrders: 1 }), 3, (w) => {
      if (lentTotal(w.player) <= 0) return;
      at = w.time;
      return true;
    });
    expect(at).toBeGreaterThanOrEqual(0);
    castFor(world, build({}), at + 12.5 - world.time);
    expect(lentTotal(world.player)).toBeGreaterThan(0);
    castFor(world, build({}), at + 13.5 - world.time);
    expect(lentTotal(world.player)).toBe(0);
  });

  test("his own Battle Command's +1 is his for good once cast", () => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    castFor(world, build({ battleCommand: 1 }), 3, (w) => w.player.allSkills === 1);
    expect(world.player.allSkills).toBe(1);
    castFor(world, build({}), 70);
    expect(world.player.allSkills).toBe(1);
  });
});
