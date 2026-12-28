// Tristram laid as D2's own map (HOR-2032): what the extraction takes from D2's tables for it (tools/extract-tristram.ts),
// the gibbet at its preset spot, and the map's rules in a run (tristramMap.ts): where it lies, what stands in the way,
// how a monster finds its way round a wall, where monsters come in and where the camera looks.
import { existsSync, readFileSync } from 'node:fs';
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { subtileAt, subtileCentre, type CampGrid } from '../src/game/camp.ts';
import { MapWalls, pickMap, placeMap, spawnSpots } from '../src/game/tristramMap.ts';
import type { World } from '../src/game/types.ts';
import { STEPS } from '../tools/extract-all.ts';
import { TRISTRAM_ROOM } from '../tools/extract-scenery.ts';
import { GIBBET, LEVEL, OBJECTS } from '../tools/extract-tristram.ts';

// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const { TristramView } = await import('../src/game/tristramView.ts');
const { SearchScene } = await import('../src/game/cainSearchView.ts');

/** A grid `size` cells square, blocked where `wall(sx, sy)` says. */
function grid(size: number, wall: (sx: number, sy: number) => boolean = () => false): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}
const base64 = (g: CampGrid) => Buffer.from(g.blocked).toString('base64');

describe('what the extraction takes from D2’s tables', () => {
  test('levels.txt’s Tristram, whose lvlprest.txt files are Tri_Town4.ds1 alone in 1.14', () => {
    expect(LEVEL).toBe('Act 1 - Tristram');
    expect(TRISTRAM_ROOM).toBe('Act1/Tristram/Tri_Town4.ds1');
  });

  test('its objects by D2’s Act I preset table (objpreset.txt), each its objects.txt Id in the mode the town shows', () => {
    expect(GIBBET).toBe(26);
    expect(OBJECTS).toEqual({
      43: { kind: 'fire', id: 160, mode: 'ON' },
      44: { kind: 'fire', id: 161, mode: 'ON' },
      45: { kind: 'fire', id: 162, mode: 'ON' },
      70: { kind: 'corpse', id: 57, mode: 'NU' },
      74: { kind: 'body', id: 239, mode: 'NU' },
      75: { kind: 'body', id: 245, mode: 'NU' },
      76: { kind: 'cow', id: 250, mode: 'NU' },
      103: { kind: 'wirt', id: 268, mode: 'NU' },
    });
  });

  test('the Town part writes it, its own manifest beside the camp’s', () => {
    expect(STEPS.find((step) => step.name === 'Town')?.manifests).toEqual(['town', 'tristram']);
  });
});

// The real map, where the checkout has the Town part from HOR-2032 on (not a cloud session's).
const TRISTRAM = 'public/d2/tristram.json';
describe.skipIf(!existsSync(TRISTRAM))('D2’s map as extracted', () => {
  if (!existsSync(TRISTRAM)) return;
  const manifest = JSON.parse(new TextDecoder().decode(readFileSync(TRISTRAM)));
  const [map] = manifest.maps;

  test('Tri_Town4.ds1 at the level’s 43 × 48, its gibbet at the DS1’s preset spot and its way in at its special tile', () => {
    expect(manifest.maps.map((m: { file: string }) => m.file)).toEqual([TRISTRAM_ROOM]);
    expect([map.width, map.height]).toEqual([43, 48]);
    // The DS1 places objpreset 26 at subtile (136, 138); its style-30 special tile is cell (34, 16).
    const at = subtileCentre(136, 138);
    expect(map.gibbet).toEqual(at);
    expect(map.entry).toEqual({ x: (34 - 16) * 80, y: (34 + 16) * 40 });
  });

  test('the gibbet stands on the street, reached from the way in, and so does the way in', () => {
    const walls = MapWalls.of(map, { x: 0, y: 0 });
    expect(walls.blocked(map.gibbet.x, map.gibbet.y)).toBe(false);
    expect(walls.blocked(map.entry.x, map.entry.y)).toBe(false);
    // Monsters come in all round the town, at its edges and doorways.
    expect(walls.spawns.length).toBeGreaterThan(300);
  });
});

describe('where the map lies', () => {
  test('D2 picks one of a preset level’s files a visit', () => {
    expect(pickMap(['a'], () => 0.99)).toBe('a');
    expect(pickMap(['a', 'b', 'c'], () => 0.5)).toBe('b');
    expect(pickMap([], () => 0.5)).toBeNull();
  });

  test('on the run’s tiles, its way in on the hero’s tile', () => {
    const map = { width: 43, height: 48, entry: { x: 1440, y: 2000 } };
    for (const hero of [
      { x: 0, y: 0 },
      { x: 12345, y: -6789 },
      { x: -431.5, y: 77.25 },
    ]) {
      const at = placeMap(map, hero);
      expect(Number.isInteger(at.tx) && Number.isInteger(at.ty)).toBe(true);
      expect(at).toMatchObject({ x: (at.tx - at.ty) * 80, y: (at.tx + at.ty) * 40 });
      // Within half a tile of her: the diamond round her tile's centre.
      const entry = { x: map.entry.x + at.x - hero.x, y: map.entry.y + at.y - hero.y };
      expect(Math.abs(entry.x) / 80 + Math.abs(entry.y) / 40).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('its walls (MapWalls)', () => {
  // A 20-cell map, a wall across it at sx = 50 with a gap at sy 41-43 (a doorway), and the rest open.
  const wall = (sx: number, sy: number) => sx === 50 && (sy < 41 || sy > 43);
  const entry = subtileCentre(20, 20);
  const walls = new MapWalls(grid(20, wall), { x: 0, y: 0 }, entry);

  test('off the map and in its walls stands in the way; a step into a wall slides along it', () => {
    expect(walls.blocked(entry.x, entry.y)).toBe(false);
    const inWall = subtileCentre(50, 10);
    expect(walls.blocked(inWall.x, inWall.y)).toBe(true);
    expect(walls.blocked(-5000, 0)).toBe(true);
    const near = walls.nearestOpen(inWall.x, inWall.y);
    expect(walls.blocked(near.x, near.y)).toBe(false);
    const from = subtileCentre(48, 10);
    // Straight at the wall along the floor's first axis (down-right on screen), with a little of the other in it.
    const to = walls.slide(from.x, from.y, 40, 10);
    expect(walls.blocked(to.x, to.y)).toBe(false);
    expect(subtileAt(to.x, to.y).sx).toBeLessThan(50);
  });

  test('a pocket the hero can’t walk to from the way in stands in the way too', () => {
    const boxed = (sx: number, sy: number) => (sx === 70 || sx === 80 || sy === 70 || sy === 80) && sx >= 70 && sx <= 80 && sy >= 70 && sy <= 80;
    const box = new MapWalls(grid(20, boxed), { x: 0, y: 0 }, entry);
    const inside = subtileCentre(75, 75);
    expect(box.blocked(inside.x, inside.y)).toBe(true);
  });

  test('a monster behind the wall walks round it through the doorway, not into it', () => {
    const hero = subtileCentre(60, 10);
    let at = subtileCentre(40, 10);
    let crossed = false;
    for (let t = 0; t < 2000 && Math.hypot(at.x - hero.x, at.y - hero.y) > 16; t++) {
      const way = walls.toward(at.x, at.y, hero, t * 0.05);
      at = walls.slide(at.x, at.y, way.x * 6, way.y * 6);
      const { sx, sy } = subtileAt(at.x, at.y);
      if (sx === 50) {
        expect(sy).toBeGreaterThanOrEqual(41);
        expect(sy).toBeLessThanOrEqual(43);
        crossed = true;
      }
    }
    expect(crossed).toBe(true);
    expect(Math.hypot(at.x - hero.x, at.y - hero.y)).toBeLessThanOrEqual(16);
    // And a click sends the hero round it the same way.
    const way = walls.route(subtileCentre(40, 10), subtileCentre(60, 10), 0);
    const straight = { x: hero.x - subtileCentre(40, 10).x, y: hero.y - subtileCentre(40, 10).y };
    expect(way.x * straight.x + way.y * straight.y).toBeLessThan(Math.hypot(straight.x, straight.y) * 0.999);
  });

  test('monsters come in at the map’s edge and its doorways, out of view, nearest where the game would have had them', () => {
    const open = new Uint8Array(100 * 100).fill(1);
    for (let sy = 0; sy < 100; sy++) for (let sx = 0; sx < 100; sx++) if (wall(sx, sy)) open[sy * 100 + sx] = 0;
    const spots = new Set(spawnSpots(open, 100, 100));
    // The map's edge, and the gap in the wall.
    expect(spots.has(0 * 100 + 30)).toBe(true);
    expect(spots.has(42 * 100 + 50)).toBe(true);
    // Not the open floor in the middle of a room.
    expect(spots.has(20 * 100 + 20)).toBe(false);
    const eye = subtileCentre(25, 25);
    const spot = walls.spawnPoint({ x: eye.x + 600, y: eye.y }, eye, 400, 300, eye, 2000);
    expect(Math.abs(spot.x - eye.x) > 440 || Math.abs(spot.y - eye.y) > 340).toBe(true);
    expect(walls.blocked(spot.x, spot.y)).toBe(false);
    expect(spots.has(subtileAt(spot.x, spot.y).sy * 100 + subtileAt(spot.x, spot.y).sx)).toBe(true);
    // None in reach of her: on the street where the game would have had it, never so far the field sends it back out.
    const near = walls.spawnPoint({ x: eye.x + 600, y: eye.y }, eye, 400, 300, eye, 100);
    expect(near).toEqual(walls.nearestOpen(eye.x + 600, eye.y));
  });

  test('the camera is held off the map’s edge, as the camp’s', () => {
    const corner = subtileCentre(1, 1);
    const eye = walls.eye(corner, 400, 300);
    expect(eye.x !== corner.x || eye.y !== corner.y).toBe(true);
    const middle = subtileCentre(50, 50);
    expect(walls.eye(middle, 400, 300)).toMatchObject({ x: middle.x, y: middle.y, onMap: true });
  });
});

describe('laid in a run (tristramView.ts), the gibbet at its preset spot', () => {
  const look = { page: 0, x: 0, y: 0, frameWidth: 4, frameHeight: 4, frames: 1, columns: 1, originX: 2, originY: 2, fps: 0 };
  const gibbet = subtileCentre(60, 62);
  const map = {
    file: TRISTRAM_ROOM,
    width: 20,
    height: 20,
    pieces: [{ layer: 'floor' as const, x: 0, y: 0, sheet: 0 }],
    blocked: base64(grid(20)),
    objects: [{ kind: 'fire' as const, x: 160, y: 80, sheet: 0, light: { radius: 17, color: 0xffffff } }],
    gibbet,
    entry: subtileCentre(50, 52),
  };
  const art = { manifest: { gap: 2, pages: [], sheets: [look], maps: [map] }, looks: [{ frames: [Texture.WHITE], anchorX: 0.5, anchorY: 0.5, fps: 0, glow: null }], textures: [] };

  test('round the hero, her at its way in, the gibbet where the DS1 puts it, its fires lit', () => {
    const hero = { x: 5000, y: 3000 };
    const world = { layer: new Container(), player: { ...hero } } as unknown as World;
    const view = new TristramView(art as never, world, () => 0);
    const at = placeMap(map, hero);
    expect(view.gibbet).toEqual({ x: gibbet.x + at.x, y: gibbet.y + at.y });
    expect(view.arrival).toEqual({ x: map.entry.x + at.x, y: map.entry.y + at.y });
    expect(view.room).toEqual({ file: TRISTRAM_ROOM, tx: at.tx, ty: at.ty, width: 20, height: 20 });
    expect(view.lights).toEqual([{ x: 160 + at.x, y: 80 + at.y, light: { radius: 17, color: 0xffffff } }]);
    view.remove();
  });

  test('Cain’s gibbet hangs at the map’s spot, not ahead of her on the grass', () => {
    const world = { layer: new Container(), player: { x: 0, y: 0, radius: 10 }, time: 0, act: 0, events: [] } as unknown as World;
    const spot = { x: 1234, y: 567 };
    const host = {
      tree: () => false,
      stones: () => false,
      layScroll: () => {},
      clearSpot: (s: { x: number; y: number }) => s,
      crowded: () => 0,
      gibbetAt: () => spot,
      banner: () => {},
      speak: () => {},
      freed: () => {},
      gone: () => {},
    };
    const scene = new SearchScene(world, Promise.resolve(null), host);
    scene.enterTristram();
    expect(scene.gibbetSpot).toEqual(spot);
    scene.remove();
  });
});
