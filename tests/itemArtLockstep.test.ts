// HOR-8157: what loads up front with the items (each floor pickup's fall, the barrel, the urn and the chests) fails piece
// by piece and is tried again later (itemArt.ts orRetried). A page whose piece hadn't come played without it: gold and
// potions dropped with no fall (picked up at once, where the replay's still tumbled), chests the same, and a barrel
// broken or a chest opened left no body (world.corpses, which the checksum counts and which makes room among the
// others). The replay has them all. In a lockstep run they play by items.json's numbers now (playedPickup,
// playedObject), the picture's or not; offline as before.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { newBelt } from '../src/game/belt.ts';
import { spawnCorpse } from '../src/game/effects.ts';
import type { ItemArt } from '../src/game/itemArt.ts';
import { playedObject, playedPickup } from '../src/game/itemStandIns.ts';
import { spawnPickup, updatePickups } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { SheetInfo } from '../src/game/sprites.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy, World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
  worldLabel: () => new Sprite(Texture.WHITE),
}));

const DT = 1 / 30;
const sheet = (directions: number, framesPerDirection: number, fps?: number): SheetInfo => ({ file: 'x.png', directions, framesPerDirection, frameWidth: 40, frameHeight: 60, originX: 20, originY: 50, ...(fps && { fps }) });
/** items.json's numbers, as the extraction has them: gold's four piles of 17 frames, a potion's 12, a chest, a barrel's breaking. */
const SHEETS = {
  pickups: { gold: { ...sheet(4, 17), restTop: -17 }, potion: { ...sheet(1, 12), restTop: -8 } },
  objects: { chest: { NU: sheet(1, 1), ON: sheet(1, 1) }, sparklyChest: { NU: sheet(1, 6), ON: sheet(1, 6) }, barrel: { NU: sheet(1, 1), OP: sheet(1, 10, 20) }, urn: { NU: sheet(1, 1), OP: sheet(1, 9, 20) } },
};
/** A picture as the art makes it from those numbers. */
const picture = (info: SheetInfo) => ({
  frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => new Texture({ source: Texture.WHITE.source }))),
  directions: info.directions,
  framesPerDirection: info.framesPerDirection,
  anchorX: info.originX / info.frameWidth,
  anchorY: info.originY / info.frameHeight,
  ...(info.fps && { fps: info.fps }),
});

/** The item art with every piece's picture in, or with every piece failed at load (its numbers kept). */
function itemArt(pictures: boolean): ItemArt {
  const pickups = pictures ? Object.fromEntries(Object.entries(SHEETS.pickups).map(([k, info]) => [k, { anim: picture(info), restTop: info.restTop }])) : {};
  const objects = pictures ? Object.fromEntries(Object.entries(SHEETS.objects).map(([k, modes]) => [k, Object.fromEntries(Object.entries(modes).map(([m, info]) => [m, picture(info)]))])) : {};
  return { icons: {}, uniqueIcons: {}, flippies: {}, uniqueFlippies: {}, pickups, pickupIcons: {}, gems: [], objects, sheets: SHEETS } as unknown as ItemArt;
}

/** A run's world as the floor sees it; in lockstep or not, its item art's pictures in or not. */
function makeWorld(pictures: boolean, lockstep: boolean) {
  timeLockstep(lockstep);
  const items = itemArt(pictures);
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'normal',
    time: 0,
    gold: 0,
    act: 0,
    player: newPlayer('sorceress', {} as HeroView),
    enemies: [],
    corpses: [],
    hostiles: [],
    missiles: [],
    pickups: [],
    belt: newBelt(4),
    gemCount: 0,
    events: [],
    carry: () => true,
    layer: new Container(),
    monsters: { lockstep },
    art: {
      gems: [],
      pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() },
      items,
      anims: { ...items.objects },
      missiles: {},
    },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

/** Ticks till a pickup dropped at her feet is taken (it can't be while it tumbles); null if never in 3 s. */
function takenAfter(pictures: boolean, lockstep: boolean, kind: 'gold' | 'potion') {
  const world = makeWorld(pictures, lockstep);
  // A potion at full life goes into her belt, so it's taken as gold is.
  const p = spawnPickup(world, kind, world.player.x, world.player.y, 10);
  for (let t = 0; t < 90; t++) {
    world.time += DT;
    updatePickups(world, DT);
    if (p.dead) return t;
  }
  return null;
}

/** A barrel broken in front of her: the bodies it leaves. */
function brokenBarrel(pictures: boolean, lockstep: boolean) {
  const world = makeWorld(pictures, lockstep);
  const sprite = new Sprite(Texture.WHITE);
  const barrel = { x: 30, y: 0, rank: 'breakable', type: { art: 'barrel', look: null }, anims: null, look: null, direction: 0, tint: 0xffffff, sprite } as unknown as Enemy;
  spawnCorpse(world, barrel);
  return world.corpses.map((c) => [c.anim.framesPerDirection, c.anim.fps ?? 0]);
}

describe("the items' art loaded up front plays by items.json's numbers in a lockstep run (HOR-8157)", () => {
  test("a failed piece's stand-in has its picture's numbers; a piece that came is the picture itself", () => {
    const failed = itemArt(false);
    const came = itemArt(true);
    const placeholder = new Texture({ source: Texture.WHITE.source });
    const gold = playedPickup(failed, 'gold', placeholder)!;
    expect([gold.anim.directions, gold.anim.framesPerDirection, gold.restTop]).toEqual([4, 17, -17]);
    expect(playedPickup(came, 'gold', placeholder)).toBe(came.pickups.gold);
    expect(playedObject(failed, 'barrel')!.OP!.framesPerDirection).toBe(10);
    expect(playedObject(failed, 'barrel')).toBe(playedObject(failed, 'barrel'));
    expect(playedObject(came, 'barrel')).toBe(came.objects.barrel);
    expect(playedPickup(failed, 'scroll', placeholder)).toBeNull();
  });

  test('gold and a potion at her feet are taken on the same tick with their pictures and without', () => {
    for (const kind of ['gold', 'potion'] as const) {
      const withArt = takenAfter(true, true, kind);
      expect(withArt, kind).toBeGreaterThan(0);
      expect(takenAfter(false, true, kind), kind).toBe(withArt);
    }
  });

  test('a chest falls for as long with its picture and without', () => {
    for (const value of [0, 1]) {
      const fall = (pictures: boolean) => spawnPickup(makeWorld(pictures, true), 'chest', 0, 0, value).flippy?.frames;
      expect(fall(true), `value ${value}`).toBeGreaterThan(0);
      expect(fall(false), `value ${value}`).toBe(fall(true));
    }
  });

  test('a broken barrel leaves the same body with its picture and without', () => {
    expect(brokenBarrel(true, true)).toEqual([[10, 20]]);
    expect(brokenBarrel(false, true)).toEqual(brokenBarrel(true, true));
  });

  test('offline it plays as before: without the picture, no fall and no body', () => {
    expect(takenAfter(false, false, 'gold')).toBe(0);
    expect(spawnPickup(makeWorld(false, false), 'chest', 0, 0, 0).flippy).toBeNull();
    expect(brokenBarrel(false, false)).toEqual([]);
    timeLockstep(false);
  });
});
