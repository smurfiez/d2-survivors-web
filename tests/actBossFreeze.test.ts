// HOR-1482: an act boss beside a hero who stands still keeps fighting. Blades of Ice's cubes touch every tenth of a
// second for 1.2 s and its release comes every fourth blow, so each freeze was renewed before it thawed: Mephisto,
// Andariel and Duriel stood frozen 19 of 20 s beside the reporter's Assassin (Nightmare, a headless boot) and never
// struck. An act boss's freeze isn't renewed now, and none takes it till it has stood free
// twice as long as it was held (ACT_BOSS_THAW): frozen a third of the time at most.
// HOR-3659: her claws land on rolls, and a run of misses left the horde frozen 0.83 of the time, under the 0.9 it holds
// in 96 seeds of 100 (0.92). From a seed, the same claws land each run.
import { beforeEach, describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { ACT_BOSS_THAW, freeze, isFrozen, updateAfflictions } from '../src/game/afflictions.ts';
import type { Enemy, EnemyRank } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

const FRAME = 1 / 60;

beforeEach(() => seedRandom(1482));

function monster(rank: EnemyRank) {
  return Object.assign(dummy(30, 0, 22), { rank }) as unknown as Enemy;
}

/** The share of `seconds` the monster stood frozen beside an Assassin clawing it with Blades of Ice, and its longest thaw. */
function bladesOfIce(rank: EnemyRank, seconds = 20) {
  const e = monster(rank);
  const world = castWorld('assassin', [e]);
  let frozen = 0;
  let free = 0;
  let longestFree = 0;
  castFor(world, build({ bladesOfIce: 1 }), seconds, (w) => {
    if (isFrozen(w, e)) {
      frozen++;
      free = 0;
    } else longestFree = Math.max(longestFree, (free += FRAME));
  });
  return { share: (frozen * FRAME) / seconds, longestFree };
}

describe("an act boss isn't frozen for good (HOR-1482)", () => {
  test('Blades of Ice freezes an act boss a third of the time at most (it was 0.97), and lets it stand free between', () => {
    const boss = bladesOfIce('actBoss');
    // Was 0.97: frozen again before each freeze thawed.
    expect(boss.share).toBeLessThanOrEqual(1 / 3 + 0.02);
    expect(boss.share).toBeGreaterThan(0.1);
    // Normal's freeze of an act boss: Blades of Ice's 290 frames at its 0.15 (sorceress.ts FREEZE), 1.74 s.
    expect(boss.longestFree).toBeGreaterThanOrEqual(ACT_BOSS_THAW * 1.74 - FRAME);
  });

  test('the horde still freezes as it did', () => {
    expect(bladesOfIce('normal').share).toBeGreaterThan(0.9);
  });

  test("an act boss's freeze isn't renewed while it holds, and the next waits for the thaw", () => {
    const e = monster('actBoss');
    const world = castWorld('assassin', [e]);
    const at = (t: number) => {
      world.time = t;
      updateAfflictions(world, FRAME);
    };
    freeze(world, e, 1);
    at(0.5);
    freeze(world, e, 1);
    at(0.99);
    expect(isFrozen(world, e)).toBe(true);
    at(1.01);
    expect(isFrozen(world, e)).toBe(false);
    // Held 1 s: free for ACT_BOSS_THAW s.
    at(1 + ACT_BOSS_THAW - 0.1);
    freeze(world, e, 1);
    expect(isFrozen(world, e)).toBe(false);
    at(1 + ACT_BOSS_THAW + 0.1);
    freeze(world, e, 1);
    expect(isFrozen(world, e)).toBe(true);
  });

  test("any other monster's freeze is renewed, as before", () => {
    const e = monster('boss');
    const world = castWorld('assassin', [e]);
    freeze(world, e, 1);
    world.time = 0.5;
    freeze(world, e, 1);
    world.time = 1.4;
    updateAfflictions(world, FRAME);
    expect(isFrozen(world, e)).toBe(true);
  });
});

