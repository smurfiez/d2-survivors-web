// Gear's "+7 to Raven" (Ravenlore, HOR-840) raises the ravens the Druid's pack keeps once Raven has evolved: they're
// still D2's ravens, and D2's +Raven raises them whatever else he summons. It reached nothing past Raven.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { ravenHits } from '../src/game/classes/druid.ts';
import { minionsOf } from '../src/game/minions.ts';

/** The pecks each raven of a Summon Grizzly cast has, with `raven` levels of +Raven on the gear. */
function ravenPecks(raven: number) {
  const world = castWorld('druid', [dummy(200, 0)]);
  if (raven) world.player.skillLevels = { raven };
  castOnce(world, build({ summonGrizzly: 1 }), 'summonGrizzly', 0.1);
  return minionsOf(world, 'raven').map((m) => m.hitsLeft);
}

describe('the pack ravens', () => {
  test('come with Summon Grizzly, a maxed Raven', () => {
    const pecks = ravenPecks(0);
    expect(pecks.length).toBeGreaterThan(0);
    expect(new Set(pecks)).toEqual(new Set([ravenHits(8)]));
  });

  test("take gear's +7 to Raven", () => {
    expect(new Set(ravenPecks(7))).toEqual(new Set([ravenHits(15)]));
  });
});
