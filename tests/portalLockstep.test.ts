// HOR-8157: the red portal played by its picture. Its gate and swirl were missiles only where this page had loaded the
// picture (world.missiles, which the world's checksum counts), and its footprint (Portal.under: when she goes through,
// where the act's end piles its loot, actPortal.ts offThePile) was the picture's size where it was in and a 36 by 70
// oval where it wasn't. The replay loads it soon after a run opens; a page on a slow or failing line may never have
// it, and parted from its replay from the portal's opening on, at every act's end and so at every won run's. In a
// lockstep run (an online one and its replay) it plays by scenery.json's numbers now, with its picture or without;
// offline it plays as before.
import { Container, Texture, TextureSource } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { plainFields } from '../src/game/checksum.ts';
import { knowPortalSheets, Portal } from '../src/game/portal.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 30;

/** scenery.json's red portal and its swirl, as the extraction has them. */
const SHEETS = {
  redportal: { directions: 1, framesPerDirection: 30, frameWidth: 46, frameHeight: 90, originX: 23, originY: 85, fps: 19.53125, blend: 'normal' as const, loopStart: 15, loopEnd: 29, light: { radius: 19, color: 16742520 } },
  'redportal.glow': { directions: 1, framesPerDirection: 30, frameWidth: 204, frameHeight: 204, originX: 101, originY: 139, fps: 19.53125, blend: 'add' as const, loopStart: 15, loopEnd: 29 },
};

/** Its picture as scenery.ts loadMissileSheets makes it from those numbers. */
function picture(info: (typeof SHEETS)[keyof typeof SHEETS]) {
  const source = new TextureSource({ width: info.frameWidth, height: info.frameHeight });
  return {
    frames: [Array.from({ length: info.framesPerDirection }, () => new Texture({ source }))],
    directions: 1,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    fps: info.fps,
    blend: info.blend,
    loop: [info.loopStart, info.loopEnd] as [number, number],
    explosion: null,
    overlay: null,
    light: 'light' in info ? info.light : null,
  };
}

/** A run's world round a hero at (0, 0), the portal's picture loaded on this page or not. */
function runWorld(art: boolean): World {
  return {
    time: 0,
    layer: new Container(),
    player: { x: 0, y: 0, radius: 12, stillFor: 1 },
    view: { halfW: 400, halfH: 300 },
    missiles: [],
    art: { missiles: art ? { redportal: picture(SHEETS.redportal), 'redportal.glow': picture(SHEETS['redportal.glow']) } : {} },
  } as unknown as World;
}

/** The world's missiles as the checksum reads them (checksum.ts: their count and plain fields). */
function missilesSum(world: World) {
  const out: string[] = [String(world.missiles.length)];
  plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, world.missiles, 3);
  return out.join(',');
}

/** Where on a grid round its foot she stands in it, as a string of 0 and 1. */
function footprint(world: World, portal: Portal) {
  let marks = '';
  for (let dy = -110; dy <= 20; dy += 5) for (let dx = -40; dx <= 40; dx += 4) marks += portal.under(portal.x + dx, portal.y + dy) ? '1' : '0';
  void world;
  return marks;
}

/** Ticks till she, standing still at (dx, dy) off its foot, goes through; null if she never does in 5 s. */
function through(art: boolean, dx: number, dy: number) {
  const world = runWorld(art);
  const portal = new Portal(world, 0, 150);
  Object.assign(world.player, { x: portal.x + dx, y: portal.y + dy });
  for (let t = 0; t < 150; t++) if (portal.through(world, DT)) return t;
  return null;
}

afterEach(() => timeLockstep(false));

describe('the red portal in a lockstep run plays by its numbers, its picture loaded or not (HOR-8157)', () => {
  test('its gate and swirl are the same missiles to the checksum with its picture and without', () => {
    knowPortalSheets(SHEETS);
    timeLockstep(true);
    const withArt = runWorld(true);
    const without = runWorld(false);
    new Portal(withArt, 0, 150);
    new Portal(without, 0, 150);
    expect(withArt.missiles.length).toBe(2);
    expect(missilesSum(without)).toBe(missilesSum(withArt));
  });

  test('she stands in it on the same spots, and goes through on the same tick, with its picture and without', () => {
    knowPortalSheets(SHEETS);
    timeLockstep(true);
    const withArt = runWorld(true);
    const without = runWorld(false);
    const a = new Portal(withArt, 0, 150);
    const b = new Portal(without, 0, 150);
    expect(footprint(without, b)).toBe(footprint(withArt, a));
    // High on the gate's picture and outside the oval that stood in for it (36 by 70): the case that parted.
    expect(through(true, 18, -80)).not.toBeNull();
    expect(through(false, 18, -80)).toBe(through(true, 18, -80));
  });

  test('offline it plays as before: the picture where it is in, the oval where it is not', () => {
    knowPortalSheets(SHEETS);
    const withArt = runWorld(true);
    const without = runWorld(false);
    new Portal(withArt, 0, 150);
    new Portal(without, 0, 150);
    expect(withArt.missiles.length).toBe(2);
    expect(without.missiles.length).toBe(0);
    expect(through(true, 18, -80)).not.toBeNull();
    expect(through(false, 18, -80)).toBeNull();
  });
});
