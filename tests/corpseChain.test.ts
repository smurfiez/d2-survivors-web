// HOR-3378: a player wasn't sure Corpse Explosion's Chain worked. Since HOR-4942 what any blast kills leaves a corpse the
// next cast can blow up, as D2's does (it left nothing before), and Chain blows up the most crowded corpse of its blast's
// kills in the same cast, at half. Held here.
import { beforeEach, describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { drawFrom, seedRandom } from './random.ts';

const DT = 1 / 60;

// Every roll from a seed (HOR-3659's rule): a kill now and then rolled an item drop, whose floor label wants a canvas
// Node hasn't got, and the test failed one run in five on it. The same rolls each run.
beforeEach(() => seedRandom(3378));
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * A body at (130, 0) by a weak monster at (170, 0) its blast kills, and a sturdy one at (225, 0) out of its reach but in
 * reach of a blast where the weak one falls. Two casts of level-1 Corpse Explosion under `option`: what the sturdy one
 * took from the first, whether the second found a corpse to blow up, and what it took in all.
 */
function twoBlasts(option: string | null) {
  const weak = dummy(170, 0);
  weak.maxLife = 100;
  weak.life = 1;
  const sturdy = dummy(225, 0);
  const world: World = castWorld('necromancer', [slain(130, 0, 1000), weak, sturdy]);
  if (option) world.player.skillMods = { corpseExplosion: option };
  // His upkeep notes the body before the cast looks for one.
  kitFor('necromancer')!.update!(world, DT);
  expect(castOnce(world, build({ corpseExplosion: 1 }), 'corpseExplosion', 0.5)).toBe(true);
  expect(weak.dead).toBe(true);
  const first = sum(sturdy.hits);
  kitFor('necromancer')!.update!(world, DT);
  const again = castOnce(world, build({ corpseExplosion: 1 }), 'corpseExplosion', 0.5);
  return { first, again, took: sum(sturdy.hits) };
}

/** What the sturdy one takes from a plain corpse of the weak one's life where the weak one fell. */
function plainBlast() {
  const sturdy = dummy(225, 0);
  const world = castWorld('necromancer', [slain(170, 0, 100), sturdy]);
  kitFor('necromancer')!.update!(world, DT);
  expect(castOnce(world, build({ corpseExplosion: 1 }), 'corpseExplosion', 0.5)).toBe(true);
  return sum(sturdy.hits);
}

describe("Corpse Explosion's kills and its Chain (HOR-3378, HOR-4942)", () => {
  // Each blast rolls D2's 70-120% of its corpse's life (HOR-5259): every roll its middle here, so blasts compare.
  beforeEach(() => void drawFrom(Math.random).mockReturnValue(0.5));

  test("what its blast kills leaves a corpse the next cast blows up, as D2's", () => {
    const plain = twoBlasts(null);
    expect(plain.first).toBe(0);
    expect(plain.again).toBe(true);
    expect(plain.took).toBeCloseTo(plainBlast(), 6);
  });

  test('Chain blows up the corpse of its kill at once, for half the damage', () => {
    const chained = twoBlasts('chain');
    expect(chained.first).toBeCloseTo(plainBlast() / 2, 6);
    // That corpse is spent: the second cast finds none.
    expect(chained.again).toBe(false);
    expect(chained.took).toBeCloseTo(chained.first, 6);
  });
});
