// The game rolls with its world's generator (src/game/simRandom.ts, HOR-1647). These answer for it from a fixed seed, so
// a roll comes out the same on every run; setup.ts puts the generator back after each test.
import { vi } from 'vitest';
import { drawWith } from '../src/game/simRandom.ts';

/** mulberry32: a small seeded generator, plenty for rolling items. */
function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The game's draws from `seed`. */
export function seedRandom(seed: number) {
  drawWith(generator(seed));
}

/** The game's draws answering `values` in turn, then `seed`'s numbers: to steer a roll's first few draws. */
export function randomFrom(values: number[], seed = 1) {
  const next = generator(seed);
  const queue = [...values];
  drawWith(() => queue.shift() ?? next());
}

/** The game's draws from `draw`, as a test once stubbed Math.random: a spy, so it can be counted and steered. */
export function drawFrom(draw: () => number) {
  const spy = vi.fn(draw);
  drawWith(spy);
  return spy;
}
