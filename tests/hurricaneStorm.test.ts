// HOR-4497: a Druid couldn't see Hurricane. It made 17 pieces a second, mostly swooshes, whose art is dark grey added
// over the floor. D2 1.14d's client makes 9 a frame (skills.txt cltcalc1's 3 rounds of 3), 225 a second, a swoosh, a
// rock or a branch at 1 in 3, on a ring 7 subtiles round him, up to cltcalc2's 75 px up, circling him counterclockwise
// (missiles.txt pCltDoFunc 60). The storm is drawn so now (classes/druid.ts hurricaneOn, effects.ts orbit).
import { readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { spawnMissile, updateMissiles } from '../src/game/effects.ts';
import type { World } from '../src/game/types.ts';

const anim = (directions: number) => ({
  frames: Array.from({ length: directions }, () => [Texture.WHITE]),
  directions,
  framesPerDirection: 1,
  anchorX: 0.5,
  anchorY: 0.5,
  fps: 25,
  blend: 'add',
  loop: null,
  explosion: null,
  overlay: null,
  light: null,
});
const world = () => ({ layer: new Container(), art: { missiles: { swoosh: anim(8), rock: anim(1) } }, missiles: [] }) as unknown as World;

test('an orbiting piece circles its pivot counterclockwise on the floor’s ellipse, lifted off it', () => {
  const w = world();
  // Starts 112 px right of him and 56 down: D2's (7, 0) subtiles.
  spawnMissile(w, 'rock', 112, 56, { duration: 1, orbit: { x: 0, y: 0, speed: 378, lift: 40 } });
  const m = w.missiles[0];
  expect(m.sprite.y).toBe(56 - 40);
  const radius = Math.hypot(112, 56 * 2);
  for (let i = 0; i < 10; i++) updateMissiles(w, 0.04);
  // Still on its ellipse (half as tall as wide), its picture 40 px over its spot on the floor, sorted by the spot.
  expect(Math.hypot(m.x, m.y * 2)).toBeCloseTo(radius, 6);
  expect(m.sprite.y).toBeCloseTo(m.y - 40, 6);
  expect(m.sprite.zIndex).toBeCloseTo(m.y + 1, 6);
  // 0.4 s at 378 px/s round it: the angle turned by speed / radius, the way that takes it up the screen on his right.
  const start = Math.atan2(56 * 2, 112);
  expect(Math.atan2(m.y * 2, m.x)).toBeCloseTo(start - (378 * 0.4) / radius, 6);
});

test('a swoosh turns its picture along the way it flies', () => {
  const w = world();
  spawnMissile(w, 'swoosh', 158, 0, { duration: 1, orbit: { x: 0, y: 0, speed: 420, lift: 0 } });
  const m = w.missiles[0];
  updateMissiles(w, 0.001);
  const dirs = new Set([m.direction]);
  for (let i = 0; i < 20; i++) {
    updateMissiles(w, 0.04);
    dirs.add(m.direction);
  }
  expect(dirs.size).toBeGreaterThan(2);
});

test("hurricaneOn makes D2's storm: 225 a second, its three pieces alike, D2's ring, lift and speeds", () => {
  const druid = readFileSync('src/game/classes/druid.ts', 'utf8');
  expect(druid).toContain('const HURRICANE_EVERY = 1 / (9 * D2_FPS);');
  expect(druid).toContain('const HURRICANE_LIFT = 75;');
  expect(druid).toContain("{ name: 'hurricaneswoosh', vel: 20, frames: 22 },");
  expect(druid).toContain("{ name: 'hurricanerock', vel: 18, frames: 20 },");
  expect(druid).toContain("{ name: 'hurricanetree', vel: 18, frames: 20 },");
  expect(druid).toContain('[[7, 0], [5, 5], [0, 7], [-5, 5], [-7, 0], [-5, -5], [0, -7], [5, -5]]');
  expect(druid).toContain('const piece = HURRICANE_PIECES[Math.floor(simRandom() * HURRICANE_PIECES.length)];');
});
