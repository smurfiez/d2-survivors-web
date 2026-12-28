// HOR-1460: a Werewolf with Fury never stands waiting between his blows. D2's Fury is the werewolf's attack, with no
// cooldown: while a monster stands in reach a blow comes every fifth of it. Since HOR-3151 there's no shift before his
// first flurry either: a form skill's first cast is its blow, and he's drawn as the form as it lands.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { FURY_TIME, wolfSwing } from '../src/game/classes/druid.ts';
import { castShare } from '../src/game/fcr.ts';
import type { World } from '../src/game/types.ts';

const FRAME = 1 / 60;
/** Every time (s) the monster was struck. */
function play(world: World, id: 'fury' | 'wearwolf', level: number, seconds: number, every?: (w: World, hits: number[]) => void) {
  const target = world.enemies[0] as ReturnType<typeof dummy>;
  const times: number[] = [];
  let seen = 0;
  castFor(world, build({ [id]: level }), seconds, (w) => {
    const all = (w.enemies as ReturnType<typeof dummy>[]).reduce((n, e) => n + e.hits.length, 0);
    for (; seen < all; seen++) times.push(w.time);
    every?.(w, target.hits);
  });
  return { times };
}

describe('a Fury werewolf never idles (HOR-1460)', () => {
  test('his first flurry comes at once: no shift, no rearing before it (HOR-3151)', () => {
    const world = castWorld('druid', [dummy(30, 0)]);
    const { times } = play(world, 'fury', 1, 3);
    // Was the 0.45 s rearing after the shift (HOR-1460), and FURY_TIME (1.4 s) before that.
    expect(times[0]).toBeLessThanOrEqual(2 * FRAME);
  });

  test('with a monster in reach, a blow every fifth of the flurry, flurry after flurry', () => {
    const world = castWorld('druid', [dummy(30, 0)]);
    const share = castShare(world.player);
    const { times } = play(world, 'fury', 1, 6);
    expect(times.length).toBeGreaterThan(15);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeLessThanOrEqual((FURY_TIME * share) / 5 + 2 * FRAME);
  });

  test('when his monster falls, the next one in reach takes the next blow, as quick as the claws would', () => {
    const first = dummy(30, 0);
    const second = dummy(400, 0);
    const world = castWorld('druid', [first, second]);
    const share = castShare(world.player);
    let arrived = -1;
    castFor(world, build({ fury: 1 }), 6, (w) => {
      if (first.hits.length && !first.dead) first.dead = true;
      if (first.dead && arrived < 0 && w.time > 2.2) {
        second.x = 30;
        arrived = w.time;
      }
      return second.hits.length > 0;
    });
    expect(arrived).toBeGreaterThan(0);
    expect(world.time - arrived).toBeLessThanOrEqual(Math.max((FURY_TIME * share) / 5, wolfSwing(8) * share) + 2 * FRAME);
  });

  test("the werewolf's own claws: the first lands half a swing in, with no shift before it (HOR-3151)", () => {
    const world = castWorld('druid', [dummy(30, 0)]);
    const share = castShare(world.player);
    const { times } = play(world, 'wearwolf', 8, 3);
    expect(times[0]).toBeCloseTo(wolfSwing(8) * share * 0.5, 1);
  });
});
