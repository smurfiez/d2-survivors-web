// A summon times what plays by the extraction's numbers in a lockstep run, never by whether this machine's art has come
// (HOR-7090, classes/art.ts lockstepLook). A raven raised before its art had loaded rose and swung on other clocks than
// one raised after (no rise, a swing every half second), so a page whose art was in, a fast line's or one that had played
// the class before, parted from its replay, which loads the art afresh: an honest run hidden and marked.
import { Texture } from 'pixi.js';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { minionsOf, spawnMinion, updateMinions } from '../src/game/minions.ts';
import { classManifest, monsterLook, summonLook } from '../src/game/classes/art.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { timeLockstep, useTimings } from '../src/game/timings.ts';
import type { Anim, AnimSet, SheetInfo } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 30;
const sheet = (framesPerDirection: number, fps: number): SheetInfo => ({ file: 'raven.png', directions: 8, framesPerDirection, frameWidth: 40, frameHeight: 50, originX: 20, originY: 45, fps });
/** The raven's sheets as classes.json gives them: a rise, a stand and a peck of 23 frames (a pecking half a second faster than without). */
const RAVEN = { NU: sheet(8, 25), S1: sheet(10, 25), A1: sheet(23, 60), 'A1-x': sheet(5, 25) };
/** The same sheets as this machine's art, once it has loaded. */
const art = (info: SheetInfo): Anim => ({ frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => Texture.WHITE)), directions: info.directions, framesPerDirection: info.framesPerDirection, anchorX: info.originX / info.frameWidth, anchorY: info.originY / info.frameHeight, fps: info.fps });
const RAVEN_ART: AnimSet = { NU: art(RAVEN.NU), S1: art(RAVEN.S1), A1: art(RAVEN.A1) };

beforeAll(async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ raven: RAVEN })));
  await classManifest();
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  timeLockstep(false);
  useTimings(null);
});

/** The tick a raven first pecks a monster beside him, its art in or not. */
function firstPeck(withArt: boolean) {
  // The same run's numbers each time: where a raven rises round him is the run's draw.
  useSimRandom(new SimRandom(7));
  const target = dummy(40, 0);
  const world = castWorld('druid', [target]);
  if (withArt) world.art.summons.raven = RAVEN_ART;
  castFor(world, build({ raven: 1 }), DT * 2);
  expect(minionsOf(world, 'raven').length).toBeGreaterThan(0);
  for (let tick = 0; tick < 300; tick++) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    world.time += DT;
    updateMinions(world, DT);
    if (target.hits.length) return tick;
  }
  return -1;
}

describe("a summon in a lockstep run times by classes.json, not by this machine's art (HOR-7090)", () => {
  test('a raven rises and pecks on the same ticks whether or not its art has come', () => {
    timeLockstep(true);
    const without = firstPeck(false);
    expect(without).toBeGreaterThan(0);
    expect(firstPeck(true)).toBe(without);
  });

  test('outside lockstep (solo play) the art it wears decides, as before', () => {
    expect(firstPeck(false)).not.toBe(firstPeck(true));
  });

  test("its look has every bare mode's numbers, and draws with the art once it's in, a blank frame till then", () => {
    timeLockstep(true);
    const world = { art: { summons: {} as Record<string, AnimSet> } } as unknown as World;
    const look = summonLook(world, 'raven')!;
    expect(Object.keys(look).sort()).toEqual(['A1', 'NU', 'S1']);
    expect(look.A1).toMatchObject({ framesPerDirection: 23, fps: 60, directions: 8, anchorX: 0.5, anchorY: 0.9 });
    expect(look.A1!.frames[0][0]).toBe(Texture.EMPTY);
    world.art.summons.raven = RAVEN_ART;
    expect(look.A1!.frames).toBe(RAVEN_ART.A1!.frames);
    // A unit the manifest doesn't have stands without a look, wherever it plays.
    expect(summonLook(world, 'nothing')).toBeNull();
  });

  test("a revived or converted monster's look times by timings.json, its bank's art drawn when it plays the same", () => {
    useTimings({ version: 1, looks: { zombie1: { A1: { framesPerDirection: 16, fps: 20 }, S1: { framesPerDirection: 12, fps: 25 } } } });
    const bank: AnimSet = { A1: { ...art(sheet(16, 20)), fps: 20 } };
    // Outside lockstep, the bank's own set.
    expect(monsterLook('zombie1', bank)).toBe(bank);
    timeLockstep(true);
    const look = monsterLook('zombie1', bank)!;
    expect(look.S1).toMatchObject({ framesPerDirection: 12, fps: 25 });
    expect(look.A1!.frames).toBe(bank.A1!.frames);
    expect(monsterLook('zombie1', null)!.A1).toMatchObject({ framesPerDirection: 16, fps: 20 });
  });
  test("a revived monster standing still in a lockstep run stands on its walk's first frame when its idle isn't in (HOR-8127)", () => {
    // The field of a monster that walks up and hits never loads its idle (bestiary.ts WALKS_UP): a revived Venom Lord's
    // bank set has its walk and its blow, no NU. Out of lockstep it stands on its walk's first frame (minions.ts show);
    // in an online run its NU, timed by timings.json, drew a blank frame, and it vanished whenever it stood still.
    useTimings({ version: 1, looks: { vd: { NU: { framesPerDirection: 12, fps: 20 }, WL: { framesPerDirection: 8, fps: 20 }, A1: { framesPerDirection: 14, fps: 20 } } } });
    const walk = art(sheet(8, 20));
    const bank: AnimSet = { WL: walk, A1: art(sheet(14, 20)) };
    timeLockstep(true);
    const look = monsterLook('vd', bank)!;
    // What plays still times its idle by the timings.
    expect(look.NU).toMatchObject({ framesPerDirection: 12, fps: 20 });
    for (let d = 0; d < 8; d++) expect(look.NU!.frames[d][0]).toBe(walk.frames[d][0]);
    // And a revived one standing beside the hero is drawn.
    useSimRandom(new SimRandom(3));
    const world = castWorld('necromancer', []);
    const m = spawnMinion(world, { group: 'revive', anims: look, life: 100, speed: 130, radius: 10, damage: 1, attackRate: 1, reach: 8, velocity: 6 }, world.player.x, world.player.y);
    for (let tick = 0; tick < 300 && m.mode !== 'NU'; tick++) {
      world.time += DT;
      updateMinions(world, DT);
    }
    for (let tick = 0; tick < 10; tick++) {
      world.time += DT;
      updateMinions(world, DT);
    }
    expect(m.mode).toBe('NU');
    expect(m.sprite.texture).not.toBe(Texture.EMPTY);
    expect(m.sprite.texture).toBe(walk.frames[0][0]);
  });
});
