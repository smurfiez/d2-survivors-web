// The Amazon's bow shots fly as long as D2's, by missiles.txt's Range at 25 frames a second, never shorter than they
// did (HOR-1230): Fire Arrow's 40 frames, Cold Arrow's 20, under its own 1.1 s (HOR-3917).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import type { SkillId } from '../src/game/classes/index.ts';

/** The flight left of `id`'s arrow one frame after it's loosed at a monster far off. */
function flight(id: SkillId) {
  const world = castWorld('amazon', [dummy(400, 0)]);
  castOnce(world, build({ [id]: 1 }), id, 0.001);
  const shot = world.projectiles.find((p) => p.kind === id);
  return shot!.life;
}

describe("the Amazon's arrows' flight (missiles.txt Range)", () => {
  test("Fire Arrow's flies D2's 40 frames, 1.6 s", () => {
    expect(flight('fireArrow')).toBeCloseTo(1.6, 1);
  });

  test("Cold Arrow's keeps its 1.1 s, longer than D2's 20 frames (0.8 s)", () => {
    expect(flight('coldArrow')).toBeCloseTo(1.1, 1);
  });
});
