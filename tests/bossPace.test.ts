// HOR-693 (HOR-627): an act boss in view walks at its pace against the hero's before Faster Run/Walk, so her run/walk
// gear, passive and haste outpace it, as D2's do; off-screen it still catches up with her as she is.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { chasePace, updateEnemies } from '../src/game/enemies.ts';
import { BASE_SPEED } from '../src/game/player.ts';
import type { Enemy } from '../src/game/types.ts';

/** How far an act boss `d` to the hero's right walks in a tenth of a second, with the hero at `speed`. */
function stride(speed: number, d: number) {
  const boss = Object.assign(dummy(d, 0, 30), { rank: 'actBoss', speed: 90 }) as Enemy;
  (boss.type as { behaviour?: string }).behaviour = 'melee';
  const world = castWorld('necromancer', [boss]);
  world.player.speed = speed;
  updateEnemies(world, 0.1);
  return d - boss.x;
}

describe('a boss keeps pace with the hero (HOR-693)', () => {
  // Faster Run/Walk 5 (upgrades.ts: +10% a level) and War Traveler's 25%.
  const quick = BASE_SPEED * 1.1 ** 5 * 1.25;

  test("in view, Faster Run/Walk doesn't speed it up", () => {
    expect(stride(quick, 200)).toBeCloseTo(stride(BASE_SPEED, 200), 6);
    expect(stride(BASE_SPEED, 200)).toBeCloseTo(BASE_SPEED * 0.9 * 0.1, 6);
  });

  test('off-screen, it catches up with the hero as fast as she is', () => {
    expect(stride(quick, 700)).toBeCloseTo(quick * 1.2 * 0.1, 6);
  });

  test("a monster that doesn't keep pace walks at its own, whatever the hero's", () => {
    const e = Object.assign(dummy(200, 0), { rank: 'normal', speed: 80 }) as Enemy;
    const world = castWorld('necromancer', [e]);
    world.player.speed = quick;
    expect(chasePace(world, e, 200, 500)).toBe(80);
  });
});
