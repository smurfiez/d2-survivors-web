// HOR-6418: a Barbarian holding Whirlwind and Leap Attack spun all the time and almost never leapt (Korean). Every
// skill fires on its own timer (the auto-cast's rule, HOR-3151): one movement skill waits while the other moves him
// (barbarian.ts busy), but once the move ends the one that waited gets its turn, not whichever the list holds first.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld, dummy } from './castWorld.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Enemy, SkillState, World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Rings of monsters that never die, near and far, for him to spin through and leap at. */
function horde(): Enemy[] {
  const list: Enemy[] = [];
  for (const r of [60, 120, 200, 280]) for (let i = 0; i < 12; i++) list.push(dummy(Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r));
  return list;
}

/** Plays `learned` standing in the horde for `seconds` with cast speed `castSpeed`; how often each skill fired. */
function play(learned: Learned, seconds: number, castSpeed = 1) {
  const world: World = castWorld('barbarian', horde());
  syncPassives(world.player, learned.passives);
  world.player.castSpeed = castSpeed;
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor('barbarian')!.update!;
  const fired = new Map<SkillId, number>(skills.map((s) => [s.id, 0]));
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    const before = skills.map((s) => s.cooldown - DT);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    skills.forEach((s, i) => s.cooldown > before[i] + 1e-9 && fired.set(s.id, fired.get(s.id)! + 1));
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update(world, DT);
    world.time += DT;
    runTimers(world);
  }
  return fired;
}

// A fast cast rate: Whirlwind is ready again by the end of each spin (castSpeed is the share of its time a recharge takes).
const FAST = 0.4;

describe('Leap Attack beside Whirlwind (HOR-6418)', { timeout: 30_000 }, () => {
  test('with a fast cast rate, listed after a maxed Whirlwind, Leap Attack takes its turns: about as often as the spins', () => {
    const fired = play(build({ whirlwind: 8, leapAttack: 1 }), 30, FAST);
    // Before, it never leapt (27 spins, 0 leaps): each spin's end went to Whirlwind, first in his list.
    expect(fired.get('leapAttack')!).toBeGreaterThanOrEqual(10);
    expect(fired.get('whirlwind')!).toBeGreaterThanOrEqual(10);
    expect(Math.abs(fired.get('leapAttack')! - fired.get('whirlwind')!)).toBeLessThanOrEqual(3);
  });

  test('listed the other way round, the same', () => {
    const fired = play(build({ leapAttack: 1, whirlwind: 8 }), 30, FAST);
    expect(fired.get('whirlwind')!).toBeGreaterThanOrEqual(10);
    expect(fired.get('leapAttack')!).toBeGreaterThanOrEqual(10);
    expect(Math.abs(fired.get('leapAttack')! - fired.get('whirlwind')!)).toBeLessThanOrEqual(3);
  });

  test('alone, each fires as often as its timer and its moves allow, as before', () => {
    const whirl = play(build({ whirlwind: 8 }), 30, FAST).get('whirlwind')!;
    const leap = play(build({ leapAttack: 1 }), 30, FAST).get('leapAttack')!;
    expect(whirl).toBeGreaterThanOrEqual(25);
    expect(leap).toBeGreaterThanOrEqual(30);
  });
});
