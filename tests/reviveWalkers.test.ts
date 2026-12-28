// Revive raises only monsters that walk (HOR-881): a piece of Diablo's Bone Prison broken by the Necromancer's summons
// rose as a revive and slid round after him into Act V on its standing frame, with no walk or blow to play. D2's
// Revive takes none of what stands still (the prison, nests, eggs, tentacles).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { minionsOf } from '../src/game/minions.ts';
import { REVIVE_LIFE } from '../src/game/classes/necromancer.ts';
import type { Enemy } from '../src/game/types.ts';

function body(speed: number, x: number): Enemy {
  const e = slain(x, 0, 300);
  Object.assign(e, { type: { ...e.type, speed, radius: 14, velocity: 0 } });
  return e;
}

/** How many revives one cast raises from three bodies (its two skeletons take the two nearest). */
const revived = (speed: number) => {
  const world = castWorld('necromancer', [body(speed, 40), body(speed, 60), body(speed, 80)]);
  // His field takes in the bodies the fighting left as it runs, before he casts.
  kitFor('necromancer')!.update!(world, 0);
  castOnce(world, build({ revive: 1 }), 'revive', 0.5);
  return minionsOf(world, 'revive').length;
};

describe('Revive', () => {
  test('raises a slain monster that walks', () => {
    expect(revived(60)).toBe(1);
  });

  test('leaves a broken piece of Bone Prison where it fell', () => {
    expect(revived(0)).toBe(0);
  });
});

describe("Revive's life (HOR-2852)", () => {
  test("D2's +200%: three times the monster's life", () => {
    expect(REVIVE_LIFE).toBe(3);
    const world = castWorld('necromancer', [body(60, 40), body(60, 60), body(60, 80)]);
    kitFor('necromancer')!.update!(world, 0);
    castOnce(world, build({ revive: 1 }), 'revive', 0.5);
    const [risen] = minionsOf(world, 'revive');
    // A body of 300 life: 300 × 3 + 60 (HOR-5342: each was halved, 480, as twice as many rose; before HOR-2852,
    // (300 × 2 + 60) × 0.5, 330).
    expect(risen.maxLife).toBeCloseTo(960, 6);
  });
});
