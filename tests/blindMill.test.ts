// HOR-8995 (a player's suggestion on Discord, backed by five more): a blinded monster took one random heading
// for the whole blind and walked it, so a pack under Cloak of Shadows' Shroud or Dim Vision drifted off every way,
// clears slowed, and The Siege's Auto-pick hero walked after strays. The owner, 3 Dec: "yes" to D2's own rule. In D2
// 1.14d a monster under Dim Vision or Cloak of Shadows thinks with its Dim Vision AI (AITHINK_Fn1_SpecialDimVision):
// one think in five it walks to a random point a few subtiles off (WalkRandomOffset, radius 3), the rest it stands for
// ten frames. So it mills about where it was blinded. Each of ours: the Necromancer's Dim Vision, the Assassin's Cloak
// of Shadows, gear's Hit Blinds Target. What else a blind does (who it fights, what it holds back) is as it was.
import { beforeEach, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { blind, updateAfflictions } from '../src/game/afflictions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { mill, MILL_REACH, MILL_STEP, MILL_THINK, millOffset, newMill } from '../src/game/mill.ts';
import { runTimers } from '../src/game/effects.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { SKILLS } from '../src/game/skills.ts';
import { seedRandom } from './random.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;

beforeEach(() => seedRandom(8995));

/** A walker at (x, y), its walk 120 px/s, a melee monster's. */
function walker(x: number, y: number): Enemy {
  const e = dummy(x, y);
  Object.assign(e, { speed: 120, type: { ...e.type, behaviour: 'melee', speed: 120, chaseSpeed: 120 } });
  return e;
}

/**
 * Plays `seconds` as a run does (the class's upkeep, where its curses and its cloak steer, the afflictions, the
 * monsters' walk), the hero standing; how far each monster got from where it stood, at most, and the share of its
 * frames it stood.
 */
function play(world: World, seconds: number) {
  const update = kitFor(world.player.cls)?.update;
  const from = new Map(world.enemies.map((e) => [e, { x: e.x, y: e.y, far: 0, still: 0, frames: 0 }]));
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    update?.(world, DT);
    updateAfflictions(world, DT);
    const was = new Map(world.enemies.map((e) => [e, { x: e.x, y: e.y }]));
    updateEnemies(world, DT);
    world.time += DT;
    runTimers(world);
    for (const [e, f] of from) {
      f.far = Math.max(f.far, Math.hypot(e.x - f.x, e.y - f.y));
      const w = was.get(e)!;
      f.frames++;
      if (Math.hypot(e.x - w.x, e.y - w.y) < 0.01) f.still++;
    }
  }
  return [...from.values()];
}

/** What a monster blinded `seconds` did: it stays near where it was, steps now and then, and stands most of the time. */
function milled(paths: ReturnType<typeof play>, seconds: number) {
  // A heading held the whole blind at 0.4 of a 120 px/s walk: 48 px a second, straight on.
  const drift = 0.4 * 120 * seconds;
  // A walk of short steps at random, not one heading: none gets as far as that heading took it, and most a good deal less.
  for (const p of paths) {
    expect(p.far).toBeLessThan(drift * 0.8);
    // D2's think: four in five stand for ten frames.
    expect(p.still / p.frames).toBeGreaterThan(0.5);
  }
  expect(paths.reduce((sum, p) => sum + p.far, 0) / paths.length).toBeLessThan(drift / 2);
  // Not frozen: they step about.
  expect(Math.max(...paths.map((p) => p.far))).toBeGreaterThan(15);
}

describe('a blinded monster mills about where it was blinded, as D2\'s Dim Vision AI (HOR-8995)', () => {
  test("gear's Hit Blinds Target: 20 s, a monster far from the hero", () => {
    const monsters = [walker(300, 0), walker(-300, 40), walker(0, 320)];
    const world = castWorld('barbarian', monsters);
    for (const e of monsters) blind(world, e, 20);
    milled(play(world, 20), 20);
  });

  test("the Necromancer's Dim Vision: the monsters round its target", () => {
    const monsters = [walker(250, 0), walker(270, 30), walker(240, -30)];
    const world = castWorld('necromancer', monsters);
    for (const e of monsters) world.grid.insert(e);
    expect(SKILLS.dimVision.cast(world, 8)).toBe(true);
    // Its 7.5 s at level 8 (curseTime), played in full.
    const seconds = 7.4;
    milled(play(world, seconds), seconds);
  });

  test("the Assassin's Cloak of Shadows: the crowd round her", () => {
    const monsters = Array.from({ length: 6 }, (_, i) => walker(Math.cos((i * Math.PI) / 3) * 90, Math.sin((i * Math.PI) / 3) * 90));
    const world = castWorld('assassin', monsters);
    for (const e of monsters) world.grid.insert(e);
    expect(SKILLS.cloakOfShadows.cast(world, 8)).toBe(true);
    // Its 5.45 s at level 8 (cloakTime).
    milled(play(world, 5.4), 5.4);
  });
});

describe("D2's Dim Vision think, as mill.ts plays it (HOR-8995)", () => {
  test("a step is D2's WalkRandomOffset(3): one of the floor's axes 3 subtiles off, the other fewer, either way", () => {
    for (let i = 0; i < 500; i++) {
      const { x, y } = millOffset();
      // Back to the floor's subtiles: 16 px across and 8 down an axis (actPortal.ts floorDistance).
      const u = (y / 8 + x / 16) / 2;
      const v = (y / 8 - x / 16) / 2;
      expect(Number.isInteger(Math.round(u * 1e6) / 1e6)).toBe(true);
      expect(Math.max(Math.abs(u), Math.abs(v))).toBeCloseTo(MILL_REACH, 6);
      expect(Math.min(Math.abs(u), Math.abs(v))).toBeLessThan(MILL_REACH);
    }
  });

  test('each think a step one time in five, else it stands MILL_THINK; one heading object throughout, {0, 0} standing', () => {
    expect(MILL_THINK).toBeCloseTo(10 / 25, 9);
    expect(MILL_STEP).toBe(0.2);
    const m = newMill(0);
    const heading = m.heading;
    const at = { x: 0, y: 0 };
    let steps = 0;
    let thinks = 0;
    for (let t = 0; t < 4000; t += DT) {
      const wasThinking = !m.to && t >= m.next;
      const h = mill(m, at, t);
      expect(h).toBe(heading);
      if (wasThinking) {
        thinks++;
        if (m.to) steps++;
      }
      if (!m.to) expect([h.x, h.y]).toEqual([0, 0]);
      // It never gets there: each step is given up, and it thinks again.
    }
    expect(steps / thinks).toBeGreaterThan(0.17);
    expect(steps / thinks).toBeLessThan(0.23);
  });
});
