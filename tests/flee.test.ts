// HOR-713: a monster put to flight runs a short way and comes back, as D2's do. It walks along a heading while it
// flees, as a swarm does, and field.ts leftBehind took that heading for a swarm's: once the hero and it were two view
// radii apart it was dropped, gone for good with its kill, its experience and an elite's drop. And at an act's end a
// monster marked to fall in the last wave was dropped as it backed out of sight, before its turn came.
// HOR-3659: a monster left behind comes back at a random point round her (HOR-3433), and is left behind past
// LEFT_BEHIND of the field's radius (reach.ts fieldRadius), at least FIELD_RADIUS's 612 since HOR-3421: measured
// against the 800 × 600 view's 500 instead, the bound failed one run in six. Rolled from a seed, it's the same each run.
import { beforeEach, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { scare, updateAfflictions } from '../src/game/afflictions.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { LEFT_BEHIND } from '../src/game/field.ts';
import { fieldRadius } from '../src/game/reach.ts';
import { seedRandom } from './random.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;

beforeEach(() => seedRandom(713));

/** A Fallen-like walker 100 px to the hero's right, quick on its feet. */
function walker(rank: Enemy['rank'] = 'normal'): Enemy {
  const e = dummy(100, 0);
  Object.assign(e, { rank, speed: 200, type: { ...e.type, behaviour: 'melee' } });
  return e;
}

const apart = (world: World, e: Enemy) => Math.hypot(e.x - world.player.x, e.y - world.player.y);

/** Plays `seconds`, the hero walking left at `pace` px/s; returns the farthest the monster got from her. */
function play(world: World, seconds: number, pace: number) {
  let farthest = 0;
  for (let t = 0; t < seconds; t += DT) {
    world.player.x -= pace * DT;
    updateAfflictions(world, DT);
    updateEnemies(world, DT);
    world.time += DT;
    for (const e of world.enemies) farthest = Math.max(farthest, apart(world, e));
  }
  return farthest;
}

describe('a monster put to flight (HOR-713)', () => {
  test.each(['normal', 'champion'] as const)('a %s flees out of range of a hero running the other way, and comes back', (rank) => {
    const e = walker(rank);
    const world = castWorld('barbarian', [e]);
    // The field's radius, as enemies.ts leftBehind's reach goes by.
    const viewRadius = fieldRadius(world.view);
    // Gear's Hit Causes Monster to Flee, held long enough for the two to part past the left-behind range.
    scare(world, e, world.player, 4);
    updateAfflictions(world, DT);
    expect(e.heading).not.toBeNull();
    expect(e.swarm).toBeUndefined();
    // She runs on while it flees: 500 px/s apart, past two view radii in about 2 s.
    play(world, 4, 300);
    expect(e.dead).toBe(false);
    expect(world.enemies).toContain(e);
    // Never farther than just past the edge it's brought back in at.
    expect(apart(world, e)).toBeLessThanOrEqual(viewRadius * LEFT_BEHIND);
    // The flight over, it's walking up again and reaches her.
    play(world, 0.1, 0);
    expect(e.heading).toBeNull();
    const before = apart(world, e);
    play(world, 6, 0);
    expect(apart(world, e)).toBeLessThan(Math.min(before, 60));
    expect(e.dead).toBe(false);
  });

  test('a swarm flying past is still dropped once left behind', () => {
    const e = walker();
    Object.assign(e, { heading: { x: 1, y: 0 }, swarm: true });
    const world = castWorld('barbarian', [e]);
    play(world, 4, 300);
    expect(e.dead).toBe(true);
  });
});

describe("a monster backing off at the act's end (HOR-489, HOR-713)", () => {
  test('one marked to fall waits out of sight for its turn, so its gem and kill come', () => {
    const e = walker();
    const world = castWorld('barbarian', [e]);
    Object.assign(e, { retiring: true, fallsAt: 5 });
    play(world, 2.5, 0);
    expect(e.dead).toBe(false);
    // Out of sight, it stands where it is.
    const { x } = e;
    play(world, 0.3, 0);
    expect(e.x).toBe(x);
  });

  test('one whose area is behind her (no wave) is gone once out of sight, as before', () => {
    const e = walker();
    const world = castWorld('barbarian', [e]);
    e.retiring = true;
    play(world, 4, 0);
    expect(e.dead).toBe(true);
  });
});
