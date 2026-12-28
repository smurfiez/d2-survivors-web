// HOR-8130 (a player's Necromancer, 16 Nov, on ff75e8ee5): Iron Maiden sent a blow back on a cursed monster in reach that
// was swinging, as D2's returns melee damage alone, but only where the monster's art said so: one with no art loaded
// (any in a replay, which never has any) sent it back whatever it was doing. A Demon casting Inferno at her was paid
// back 35,236 in the replay and nothing on her page, and the honest run parted at its first checkpoint. It's what plays
// now (the monster's mode, timed by the extraction's timings with art or without): a monster mid-swing, and no other.
import { describe, expect, test } from 'vitest';
import { drawFrom } from './random.ts';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { World } from '../src/game/types.ts';

/** A Necromancer whose Iron Maiden holds the monster beside her, cast as a run casts it. */
function cursed() {
  const monster = dummy(20, 0);
  const world = castWorld('necromancer', [monster]);
  castFor(world, build({ ironMaiden: 1 }), 2);
  return { world, monster };
}

/** What a blow of 100 on her sends back to `monster`, doing `mode`, its art loaded or not; every roll held off. */
function sentBack(world: World, monster: Dummy, mode: 'attack' | 'cast' | 'walk', art: boolean) {
  monster.mode = mode;
  monster.anims = art ? ({ A1: { frames: [[]], directions: 1, framesPerDirection: 1, anchorX: 0, anchorY: 0 } } as never) : null;
  const before = monster.hits.length;
  const roll = drawFrom(Math.random).mockReturnValue(0.999999);
  try {
    world.player.avoidHit!(world, 100);
  } finally {
    roll.mockRestore();
  }
  return monster.hits.slice(before).reduce((a, b) => a + b, 0);
}

describe('Iron Maiden pays back a monster mid-swing alone, its art loaded or not (HOR-8130)', () => {
  test('a cursed monster casting (a Demon at its Inferno) or walking is paid back nothing, with art or without', () => {
    for (const mode of ['cast', 'walk'] as const) {
      for (const art of [true, false]) {
        const { world, monster } = cursed();
        expect(sentBack(world, monster, mode, art), `${mode}, art ${art}`).toBe(0);
      }
    }
  });

  test('one mid-swing is paid back the same with its art and without', () => {
    const withArt = cursed();
    const without = cursed();
    const back = sentBack(withArt.world, withArt.monster, 'attack', true);
    expect(back).toBeGreaterThan(0);
    expect(sentBack(without.world, without.monster, 'attack', false)).toBeCloseTo(back, 6);
  });
});
