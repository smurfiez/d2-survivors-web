// HOR-8157: Conversion kept D2's swirl over each converted monster (its conversionaura missile) on the Paladin's state,
// which the world's checksum reads (paladin.ts sumState). Where this page had the overlay's art as the monster turned,
// the swirl hashed as a missile; where it hadn't (a replay loads the class's art at its own time), as nothing, and the
// run parted from its replay in its systems. The swirl is drawn only: it's kept off her state now, and a cast with its
// art and one without hash the same.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { plainFields, sumStates } from '../src/game/checksum.ts';
import { minionsOf } from '../src/game/minions.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A walking monster, as Conversion turns. */
const walker = (x: number, y: number) => Object.assign(dummy(x, y), { speed: 80, maxLife: 200, look: 'fallen' }) as unknown as Enemy;

/** The swirl's art as the class's art loads it. */
const SWIRL = { frames: [[Texture.WHITE, Texture.WHITE]], directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: [0, 1], explosion: null, overlay: null, light: null };

/** The state the checksum reads of every system, as one line. */
function systems(world: World) {
  const out: string[] = [];
  plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, sumStates(world), 4);
  return out.join(',');
}

/** One Conversion cast on the monster beside him, its overlay's art loaded or not: the systems' state each frame. */
function converted(art: boolean) {
  useSimRandom(new SimRandom(5));
  const world = castWorld('paladin', [walker(60, 0)]);
  Object.assign(world.player, { life: 1000, maxLife: 1000 });
  (world as unknown as { monsters: unknown }).monsters = { waiting: false, hold() {}, wants: () => true };
  if (art) world.art.missiles = { ...world.art.missiles, conversionaura: SWIRL as never };
  const frames: string[] = [];
  castOnce(world, build({ conversion: 1 }), 'conversion', 0.5, (w) => void frames.push(systems(w)));
  return { frames, world };
}

describe("Conversion's swirl is drawn only: its art loaded or not, her state hashes the same (HOR-8157)", () => {
  test('a monster turned with the overlay in and one turned without hash the same every frame', () => {
    const withArt = converted(true);
    const without = converted(false);
    expect(minionsOf(withArt.world, 'conversion')).toHaveLength(1);
    expect(withArt.world.missiles.some((m) => m.anim === (SWIRL as never))).toBe(true);
    expect(without.frames).toEqual(withArt.frames);
  });
});
