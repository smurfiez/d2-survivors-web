// HOR-8154: monsters stuck on the scenery. A monster walked straight at the hero and, pressed into a blocking prop, slid
// round it toward her (scenery.ts collide), choosing the side afresh each frame by the one prop it touched. Between two
// props side by side, with her behind them, each sent it back toward the other: a wall's pieces or a clump of rocks held
// it for good. In the Node harness a Druid standing past a group of Act V's rocks had two champion Crush Beasts pressed
// against it 33 s, 92 px from her, till she moved (tools/harness/probe-field.ts --by-props). Now it walks round the whole
// group in its way by its nearer edge, as D2's monsters path round what stands between them and her (World.aroundProps).
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { Scenery } from '../src/game/scenery.ts';
import { seedRandom } from './random.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 30;
// Acts IV-V's crags, bone pillars and spires (scenery.json).
const BLOCK = 40;

beforeEach(() => {
  seedRandom(8154);
  // Shrines look for the HUD to show their notices in: there's none here.
  vi.stubGlobal('document', { getElementById: () => null });
});

/** A walker at (x, y) that goes straight for her. */
function walker(x: number, y: number): Enemy {
  const e = dummy(x, y, 20);
  Object.assign(e, { speed: 120, type: { ...e.type, behaviour: 'melee', melee: [], ranged: [] } });
  return e;
}

/** Scenery holding `rocks` alone, hooked into `world` as Game.ts hooks it, and its collide. */
function propped(world: World, rocks: { x: number; y: number }[]) {
  const scenery = new Scenery(null);
  const inner = scenery as unknown as { obstacles: unknown[]; collide(world: World, dt: number): void };
  inner.obstacles = rocks.map((r) => ({ ...r, kind: { name: 'rock', block: BLOCK, flat: false, cluster: null, props: [] } }));
  world.aroundProps = (e, to) => scenery.aroundProps(e, to);
  return () => inner.collide(world, DT);
}

/** Plays up to `seconds` with her standing still; the seconds it took the walker to reach her, or null. */
function play(world: World, e: Enemy, collide: () => void, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    updateEnemies(world, DT);
    collide();
    world.time += DT;
    if (Math.hypot(e.x - world.player.x, e.y - world.player.y) < e.radius + world.player.radius + 4) return t;
  }
  return null;
}

/** A wall of `n` rocks along x through (0, `y`), each `gap` apart: too close for a body to pass between. */
const wall = (n: number, gap: number, y = 0) => Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * gap, y }));

describe('a monster with blocking props between it and the hero (HOR-8154)', () => {
  test.each([
    ['a wall of five rocks, she behind its middle', wall(5, 60), { x: 0, y: 90 }, { x: 10, y: -90 }],
    ['a wall of seven rocks, she behind it off its middle', wall(7, 55), { x: 60, y: 90 }, { x: -40, y: -100 }],
    [
      'a clump of four rocks',
      [
        { x: 0, y: 0 },
        { x: 60, y: 12 },
        { x: 25, y: -28 },
        { x: -40, y: 18 },
      ],
      { x: 10, y: 110 },
      { x: 5, y: -110 },
    ],
  ])('%s: it walks round and reaches her', (_, rocks, from, her) => {
    const e = walker(from.x, from.y);
    const world = castWorld('barbarian', [e]);
    Object.assign(world.player, her);
    const collide = propped(world, rocks);
    const took = play(world, e, collide, 15);
    expect(took).not.toBeNull();
    // Round a wall some 400 px long at its pace, not held.
    expect(took!).toBeLessThan(8);
  });

  test('one rock: it still goes round it as quickly', () => {
    const e = walker(0, 120);
    const world = castWorld('barbarian', [e]);
    Object.assign(world.player, { x: 0, y: -120 });
    const took = play(world, e, propped(world, [{ x: 0, y: 0 }]), 15);
    expect(took).not.toBeNull();
    expect(took!).toBeLessThan(3.5);
  });

  test.each([
    ['from her right', { x: 300, y: 0 }],
    ['from above her', { x: 0, y: -300 }],
    ['from below and to her left', { x: -200, y: 220 }],
  ])('nothing in its way, %s: it walks straight at her at its full pace, as ever', (_, from) => {
    const e = walker(from.x, from.y);
    const world = castWorld('barbarian', [e]);
    const steps = (w: World) => {
      updateEnemies(w, DT);
      return { x: e.x - from.x, y: e.y - from.y };
    };
    // A rock well off its way.
    propped(world, [{ x: 400, y: 400 }]);
    const step = steps(world);
    // The same step with no scenery at all.
    const bare = walker(from.x, from.y);
    const plain = castWorld('barbarian', [bare]);
    updateEnemies(plain, DT);
    expect(step.x).toBeCloseTo(bare.x - from.x, 9);
    expect(step.y).toBeCloseTo(bare.y - from.y, 9);
    expect(Math.hypot(step.x, step.y)).toBeGreaterThan(0);
  });
});
