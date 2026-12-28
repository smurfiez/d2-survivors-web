// HOR-6746 (the owner, 8 Dec: "All lasting casts"): the gear casts AUTO SWAP swaps to set II for, lastingCasts.ts
// LASTING. Each is a skill or a gear passive the gear casts; what stops once the item is off isn't among them; and what
// each leaves reads right once set I is back on: a Necromancer's curse cast from a Paladin's gear still on the monster,
// under its key, and the passive a charge cast still on her, its seconds counting down.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { GEAR_PASSIVES } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { LASTING, readLasting } from '../src/game/lastingCasts.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** A Paladin with no skills of his own among `enemies`, in the grid. */
function field(enemies: Enemy[]) {
  const world = castWorld('paladin', enemies);
  for (const e of enemies) if (!e.dead) world.grid.insert(e);
  return world;
}

/** One frame wearing `gear`, then `after` seconds with it off, as set I back on. */
function wearThenSwapBack(world: World, gear: Record<string, number>, after: number) {
  world.player.gearSkills = gear;
  syncPassives(world.player, {});
  updateGearSkills(world, DT);
  world.player.gearSkills = undefined;
  for (let t = 0; t < after; t += DT) {
    syncPassives(world.player, {});
    updateGearSkills(world, DT);
    world.time += DT;
  }
  return world;
}

describe('the casts AUTO SWAP swaps for', () => {
  test('each is a skill or a gear passive the gear casts', () => {
    for (const id of Object.keys(LASTING)) expect(Object.hasOwn(SKILLS, id) || Object.hasOwn(GEAR_PASSIVES, id), id).toBe(true);
  });

  test("none that stops once set II is off: a curse that goes with the item, a Druid's spirit or form, traps, Hydra, a spell", () => {
    const gone = ['lowerResist', 'slowMissiles', 'oakSage', 'heartOfWolverine', 'spiritOfBarbs', 'wearwolf', 'wearbear', 'vines', 'cycleOfLife'];
    const frozen = ['chargedBoltSentry', 'wakeOfFireSentry', 'infernoSentry', 'lightningSentry', 'deathSentry', 'bladeSentinel', 'bladeShield', 'hydra', 'conversion'];
    const done = ['teleport', 'fireBall', 'warCry', 'mindBlast', 'thunderStorm', 'howl', 'taunt', 'cloakOfShadows'];
    for (const id of [...gone, ...frozen, ...done]) expect(Object.hasOwn(LASTING, id), id).toBe(false);
  });

  test("a Necromancer's curse from a Paladin's gear reads missing before, and held under its key once set I is back on", () => {
    const curses = Object.entries(LASTING).filter(([id, l]) => l.kind === 'curse' && id !== 'battleCry');
    expect(curses.length).toBe(9);
    for (const [id] of curses) {
      const e = dummy(80, 0);
      const world = field([e]);
      expect(readLasting(world, id), id).toEqual({ kind: 'curse', missing: true });
      wearThenSwapBack(world, { [`charge:${id}:10`]: 20 }, 1);
      expect(readLasting(world, id), id).toEqual({ kind: 'curse', missing: false });
    }
  });

  test("a passive's charge stays on her with set I back on, its seconds counting down; none read -Infinity", () => {
    const world = field([dummy(80, 0)]);
    expect(readLasting(world, 'enchant')).toEqual({ kind: 'buff', left: -Infinity });
    wearThenSwapBack(world, { 'charge:enchant:23': 30 }, 0);
    const first = readLasting(world, 'enchant');
    expect(first.kind === 'buff' && first.left).toBeCloseTo(GEAR_PASSIVES.enchant(23), 0);
    wearThenSwapBack(world, {}, 10);
    const later = readLasting(world, 'enchant');
    expect(later.kind === 'buff' && later.left).toBeCloseTo(GEAR_PASSIVES.enchant(23) - 10, 0);
  });

  test('a fresh run reads every one without a cast: no buff on her, no minion standing', () => {
    const world = field([]);
    for (const [id, l] of Object.entries(LASTING)) {
      const read = readLasting(world, id);
      expect(read.kind, id).toBe(l.kind);
      if (read.kind === 'buff') expect(read.left, id).toBe(-Infinity);
      if (read.kind === 'summon') expect(read.up, id).toBe(0);
      if (read.kind === 'curse') expect(read.missing, id).toBe(false);
    }
  });
});
