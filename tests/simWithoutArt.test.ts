// What plays never reads art in a lockstep run (HOR-7987): an online page plays with the art it has loaded so far, and
// its replay with all of it (or the other way round), so anything that plays by art parts the two.
// Bone Prison's pieces and their crumbling, Lure's totem and Grim Ward's start went by it, and an honest Necromancer's
// runs were refused (two players', 15 Nov). Each is played here with its art and without, in lockstep and out,
// and the state the checksum reads of each system (checksum.ts sumStates) is set side by side every frame.
import { Texture } from 'pixi.js';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { classManifest } from '../src/game/classes/art.ts';
import { missileManifest } from '../src/game/missiles.ts';
import { plainFields, sumStates } from '../src/game/checksum.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { Anim, AnimSet, SheetInfo } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const sheet = (directions: number, framesPerDirection: number): SheetInfo => ({ file: 'x.png', directions, framesPerDirection, frameWidth: 60, frameHeight: 100, originX: 30, originY: 80, fps: 25 });
/** A bone-wall piece's sheets as classes.json gives them: rising, standing, crumbling for 12 frames (0.48 s). */
const BONE = { S1: sheet(1, 6), NU: sheet(1, 1), DT: sheet(1, 12) };
const UNITS = { bonePrison1: BONE, bonePrison2: BONE, bonePrison3: BONE, bonePrison4: BONE };
/** Grim Ward's rise as missiles.json gives it: 8 frames at 25 a second. */
const MISSILES = { grimwardmediumstart: { ...sheet(4, 8), blend: 'normal' } };
const art = (info: SheetInfo): Anim => ({ frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => Texture.WHITE)), directions: info.directions, framesPerDirection: info.framesPerDirection, anchorX: 0.5, anchorY: 0.8, fps: info.fps });
const boneArt = (): AnimSet => ({ S1: art(BONE.S1), NU: art(BONE.NU), DT: art(BONE.DT) });

beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: unknown) => new Response(JSON.stringify(String(url).includes('missiles') ? MISSILES : UNITS)));
  await classManifest();
  await missileManifest();
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => timeLockstep(false));

/** The state the checksum reads of every system, as one line. */
function systems(world: World) {
  const out: string[] = [];
  plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, sumStates(world), 4);
  return out.join(',');
}

/** One cast of `skill` played for `seconds`, the systems' state every frame, with its art or without. */
function played(cls: 'necromancer' | 'barbarian', skill: string, withArt: boolean, seconds: number, mods: Record<string, string> = {}) {
  useSimRandom(new SimRandom(11));
  // Lure stands its totem at a monster off from him (lureTotemArt.test.ts's); the others at a little pack before him.
  const world = castWorld(cls, mods.attract === 'lure' ? [dummy(0, 230)] : [dummy(0, 120), dummy(40, 140), dummy(-40, 150)]);
  if (withArt) {
    world.art.summons = { bonePrison1: boneArt(), bonePrison2: boneArt(), bonePrison3: boneArt(), bonePrison4: boneArt() };
    world.art.missiles = { ...world.art.missiles, grimwardmediumstart: { ...art(MISSILES.grimwardmediumstart), blend: 'normal' } as never };
  }
  world.player.skillMods = mods as never;
  const frames: string[] = [];
  castOnce(world, build({ [skill]: 10 }), skill as never, seconds, (w) => void frames.push(systems(w)));
  return frames;
}

describe('what plays never reads art in a lockstep run (HOR-7987)', () => {
  for (const [what, cls, skill, seconds, mods] of [
    ['Bone Prison: its pieces rise, stand and crumble', 'necromancer', 'bonePrison', 12, {}],
    ["Attract's Lure: its totem stands and crumbles", 'necromancer', 'attract', 8, { attract: 'lure' }],
    ['Grim Ward: it starts to work as it has risen', 'barbarian', 'grimWard', 6, {}],
  ] as const) {
    test(`${what} on the same frames with its art or without`, () => {
      timeLockstep(true);
      const without = played(cls, skill, false, seconds, mods);
      expect(new Set(without).size).toBeGreaterThan(1);
      expect(played(cls, skill, true, seconds, mods)).toEqual(without);
    });
  }

  test("the Druid's stun overlays are drawn alone: his state hashes the same with them or without (druid.ts stunMarks)", () => {
    const hash = (value: unknown) => {
      const out: string[] = [];
      plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, value, 4);
      return out.join(',');
    };
    const stunned = new Map([[{ id: 1 }, { x: 1, y: 2, until: 3 }]]);
    const marked = new Map([[{ id: 1 }, { age: 0.5 }]]);
    expect(hash({ stunned, stunMarks: marked })).toBe(hash({ stunned, stunMarks: new Map() }));
  });

  test('outside lockstep (solo play) the art still decides: Bone Prison crumbles by its own DT, Lure stands its totem only with it', () => {
    expect(played('necromancer', 'bonePrison', true, 12)).not.toEqual(played('necromancer', 'bonePrison', false, 12));
    expect(played('necromancer', 'attract', true, 8, { attract: 'lure' })).not.toEqual(played('necromancer', 'attract', false, 8, { attract: 'lure' }));
  });
});
