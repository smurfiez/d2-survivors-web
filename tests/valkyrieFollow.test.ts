// HOR-1310: the Valkyrie stood too close behind the hero. With nothing to fight she walked back to 56
// units behind the hero whenever she was farther, and stood there, on the hero's back. D2's pet AI
// (AI_Pet_EvaluateMovementPriority) leaves a pet where it is while it's within its walk radius of its owner (7
// subtiles), and walks one that strayed past it back to a random spot within it. Now the Valkyrie does the same.
import { drawFrom } from './random.ts';
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import { ALLY_FOLLOW, ALLY_HEEL, spawnAlly } from '../src/game/companions.ts';
import { runTimers } from '../src/game/effects.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;
const still: Anim = { frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 };

const world = () => castWorld('amazon', []);

function valkyrie(w: World, x: number, y: number) {
  return spawnAlly(w, x, y, { look: { idle: still, run: still, attack: still }, speed: 190, reach: 26, attackTime: () => 0.8, hit: () => {} });
}

function run(w: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    w.time += DT;
    runTimers(w);
  }
}

const from = (w: World, a: { x: number; y: number }) => Math.hypot(a.x - w.player.x, a.y - w.player.y);

describe("the Valkyrie keeps a fair distance from the hero, as D2's pets do (HOR-1310)", () => {
  afterEach(() => vi.restoreAllMocks());

  test('within her walk radius she stays where she stands', () => {
    const w = world();
    const ally = valkyrie(w, w.player.x + 120, w.player.y);
    run(w, 3);
    expect(from(w, ally)).toBeCloseTo(120, 0);
  });

  test('strayed past it, she comes back to a spot within it, never onto the hero', () => {
    for (const roll of [0, 0.5, 0.999]) {
      drawFrom(Math.random).mockReturnValue(roll);
      const w = world();
      const ally = valkyrie(w, w.player.x, w.player.y);
      w.player.x += 600;
      run(w, 6);
      // The spot the roll picks, between ALLY_HEEL and ALLY_FOLLOW from her: before, always 56 behind her.
      expect(Math.abs(from(w, ally) - (ALLY_HEEL + roll * (ALLY_FOLLOW - ALLY_HEEL)))).toBeLessThan(1);
      // Settled: she stays there.
      const at = { x: ally.x, y: ally.y };
      run(w, 2);
      expect(ally.x).toBeCloseTo(at.x, 3);
      expect(ally.y).toBeCloseTo(at.y, 3);
      vi.restoreAllMocks();
    }
  });
});
