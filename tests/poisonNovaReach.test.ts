// HOR-5412: D2's Poison Nova ring is its poisonnova missiles, flying missiles.txt Vel 12 for Range 30 frames: on the
// game's missile scale (a Fire Bolt's Vel 20 is 420 px a second, 25 frames a second) 252 px a second for 1.2 s, out to
// 302 px. Here it reached 230 at 320 px a second, 0.76 of D2's reach.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { isPoisoned } from '../src/game/afflictions.ts';
import { NOVA_REACH, NOVA_SPEED } from '../src/game/classes/necromancer.ts';
import { FIRE_BOLT_SPEED } from '../src/game/classes/sorceress.ts';

describe("Poison Nova's ring reaches as far as D2's (HOR-5412)", () => {
  test("its missiles fly D2's Vel 12 for 30 frames on the game's missile scale", () => {
    expect(FIRE_BOLT_SPEED).toBe(420);
    expect(NOVA_SPEED).toBe(252);
    expect(NOVA_REACH).toBe(302);
  });

  test('poisons a monster at 290 px, not one past the ring, and reaches it at its own pace', () => {
    const near: Dummy = dummy(290, 0);
    const far: Dummy = dummy(-330, 0);
    const world = castWorld('necromancer', [near, far]);
    let reached: number | null = null;
    castFor(world, build({ poisonNova: 1 }), 2.5, (w) => {
      if (reached === null && isPoisoned(w, near)) reached = w.time;
    });
    expect(isPoisoned(world, near)).toBe(true);
    expect(isPoisoned(world, far)).toBe(false);
    // 290 px at 252 a second: about 1.15 s after the cast (it was 0.9 s at 320).
    expect(reached).not.toBeNull();
    expect(reached!).toBeGreaterThan(1.05);
    expect(reached!).toBeLessThan(1.3);
  });
});
