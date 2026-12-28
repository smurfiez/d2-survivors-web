// HOR-787: how many Hydras stand at once. D2 1.14's skills.txt caps none (Hydra petmax 99): a hydra lasts 10 s
// (Param1 250 frames) and recharges in 1.6 s (delay 40 frames), so six stand. Here the recharge shortens with Faster Cast
// Rate and Warmth, so six is the cap. With three, a fast-casting Sorceress sank a hydra with every cast.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { HYDRA_DELAY, HYDRA_LIFE, MAX_HYDRAS, standingHydras } from '../src/game/classes/sorceress.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

/** A Sorceress whose skills recharge in `castSpeed` of their time, before a pack that never dies. */
function world(castSpeed: number) {
  const player = newPlayer('sorceress', {} as HeroView);
  player.castSpeed = castSpeed;
  return castWorld('sorceress', [dummy(200, 0), dummy(220, 20), dummy(220, -20)], player);
}

/** The most hydras that stood at once over `seconds` of casting Hydra at `level`. */
function most(castSpeed: number, seconds: number, level = 1) {
  const w = world(castSpeed);
  let top = 0;
  castFor(w, build({ hydra: level }), seconds, (x) => {
    top = Math.max(top, standingHydras(x));
  });
  return top;
}

describe("the Hydra's count (HOR-787)", () => {
  test("D2's timers: 10 s over a 1.6 s cooldown, six", () => {
    expect(MAX_HYDRAS).toBe(6);
  });

  test("D2's timers since HOR-5258: at her base cast rate, every hydra cast in a hydra's time stands, six by its end", () => {
    // A 1.6 s recharge and 10 s standing (D2's delay and Param1): the casts at 0, 1.6, ... 8 s all stand.
    expect(HYDRA_DELAY).toBeCloseTo(1.6, 10);
    expect(HYDRA_LIFE).toBe(10);
    expect(most(1, 6)).toBe(4);
    expect(most(1, 9.9)).toBe(MAX_HYDRAS);
  });

  test('however fast she casts, no more than six stand', () => {
    expect(most(0.05, 6)).toBeLessThanOrEqual(MAX_HYDRAS);
  });
});
