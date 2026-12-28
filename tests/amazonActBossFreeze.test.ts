// HOR-3904: the Amazon's freezes went round afflictions.ts freezeUntil, so her Ice Arrow froze an act boss again as
// soon as he thawed, where every other class's freeze and gear's Freezes Target wait for him to stand free twice as
// long as he was held (HOR-1482, ACT_BOSS_THAW). They go through it now.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import type { Enemy, EnemyRank } from '../src/game/types.ts';

/**
 * Whether a second Ice Arrow volley, loosed just after the first one's freeze thawed, freezes a monster of `rank` again.
 * Her hold (amazon.ts holdFrozen) keeps a frozen monster's attack waiting, so one whose wait came back was frozen.
 */
function frozenAgain(rank: EnemyRank) {
  const e = Object.assign(dummy(60, 0, 22), { rank }) as unknown as Enemy;
  const world = castWorld('amazon', [e]);
  const learned = build({ iceArrow: 1 });
  e.attackCooldown = 0;
  // The volley lands in about 0.1 s; an act boss is held 0.24 s (Ice Arrow's 1.2 at his 0.2), so it has thawed by 0.5.
  castOnce(world, learned, 'iceArrow', 0.5);
  const first = e.attackCooldown > 0;
  e.attackCooldown = 0;
  castOnce(world, learned, 'iceArrow', 0.25);
  return { first, again: e.attackCooldown > 0 };
}

describe("the Amazon's freezes wait out an act boss's thaw (HOR-3904)", () => {
  test('an act boss she froze stands free a while before Ice Arrow freezes him again', () => {
    expect(frozenAgain('actBoss')).toEqual({ first: true, again: false });
  });

  test('any other monster is frozen again at once, as before', () => {
    expect(frozenAgain('champion')).toEqual({ first: true, again: true });
  });
});
