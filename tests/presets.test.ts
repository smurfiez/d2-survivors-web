// D2's preset rooms laid as landmarks (HOR-221): where the plots put them, that they keep clear of the run's start and
// of each other, and the DS1 decoder they're cut with.
import { describe, expect, test } from 'vitest';
import { decodeDs1 } from '../src/d2/ds1.ts';
import { onRoom, PLOT, plotAt, plotsIn, siteOf, START_CLEAR, toTile, toWorld, type RoomPlan } from '../src/game/presets.ts';

const plan: RoomPlan = {
  chance: 0.5,
  seed: 1234,
  rooms: [
    { width: 9, height: 9, weight: 3 },
    { width: 17, height: 17, weight: 1 },
    { width: 17, height: 9, weight: 1 },
  ],
};

const plots = (n: number) => Array.from({ length: (2 * n + 1) ** 2 }, (_, i) => [(i % (2 * n + 1)) - n, Math.floor(i / (2 * n + 1)) - n] as const);

describe('where rooms lie', () => {
  test('tiles and the world map onto each other', () => {
    for (const [tx, ty] of [
      [0, 0],
      [3, -7],
      [-12.5, 4.25],
    ]) {
      const { x, y } = toWorld(tx, ty);
      const back = toTile(x, y);
      expect(back.tx).toBeCloseTo(tx);
      expect(back.ty).toBeCloseTo(ty);
    }
    // Tile (1, 0) is down and to the right of tile (0, 0), as on D2's grid.
    expect(toWorld(1, 0)).toEqual({ x: 80, y: 40 });
  });

  test('a plot always holds the same room in the same place', () => {
    for (const [px, py] of plots(4)) expect(siteOf(plan, px, py)).toEqual(siteOf(plan, px, py));
  });

  test('a room lies inside its plot with a tile to spare all round, so rooms never touch', () => {
    for (const [px, py] of plots(12)) {
      const site = siteOf(plan, px, py);
      if (!site) continue;
      const { width, height } = plan.rooms[site.room];
      expect(site.tx).toBeGreaterThanOrEqual(px * PLOT + 1);
      expect(site.ty).toBeGreaterThanOrEqual(py * PLOT + 1);
      expect(site.tx + width).toBeLessThanOrEqual((px + 1) * PLOT - 1);
      expect(site.ty + height).toBeLessThanOrEqual((py + 1) * PLOT - 1);
    }
  });

  test('about the chance of plots hold a room, chosen by weight', () => {
    let held = 0;
    const chosen = [0, 0, 0];
    const all = plots(30);
    for (const [px, py] of all) {
      const site = siteOf(plan, px, py);
      if (!site) continue;
      held++;
      chosen[site.room]++;
    }
    expect(held / all.length).toBeGreaterThan(0.4);
    expect(held / all.length).toBeLessThan(0.55);
    expect(chosen[0] / held).toBeGreaterThan(0.5);
    expect(chosen[0] / held).toBeLessThan(0.7);
  });

  test('no room is laid over where the run starts', () => {
    const always: RoomPlan = { ...plan, chance: 1 };
    for (let seed = 0; seed < 200; seed++) {
      for (const [px, py] of plots(1)) {
        const site = siteOf({ ...always, seed }, px, py);
        if (!site) continue;
        const { width, height } = always.rooms[site.room];
        const near = site.tx - START_CLEAR <= 0 && 0 < site.tx + width + START_CLEAR && site.ty - START_CLEAR <= 0 && 0 < site.ty + height + START_CLEAR;
        expect(near).toBe(false);
      }
    }
    // Nor does the hero stand on one there.
    expect(onRoom(always, 0, 0, 2)).toBe(false);
  });

  test('a point on a room is on it, and one beside it is not', () => {
    const always: RoomPlan = { ...plan, chance: 1 };
    const site = siteOf(always, 3, -2)!;
    const { width, height } = always.rooms[site.room];
    const middle = toWorld(site.tx + (width - 1) / 2, site.ty + (height - 1) / 2);
    expect(onRoom(always, middle.x, middle.y)).toBe(true);
    const outside = toWorld(site.tx - 1.2, site.ty + 2);
    expect(onRoom(always, outside.x, outside.y)).toBe(false);
    // With a margin, the ground just round it counts too.
    expect(onRoom(always, outside.x, outside.y, 1)).toBe(true);
  });

  test('the plots a rectangle reaches take in every point of it', () => {
    const [x0, y0, x1, y1] = [-900, -500, 1300, 700];
    const range = plotsIn(x0, y0, x1, y1);
    for (let x = x0; x <= x1; x += 97) {
      for (let y = y0; y <= y1; y += 53) {
        const { px, py } = plotAt(x, y);
        expect(px).toBeGreaterThanOrEqual(range.px0);
        expect(px).toBeLessThanOrEqual(range.px1);
        expect(py).toBeGreaterThanOrEqual(range.py0);
        expect(py).toBeLessThanOrEqual(range.py1);
      }
    }
  });
});

/** A version 18 DS1 of `w`×`h` cells: one wall layer (with its orientations), one floor layer, a shadow and objects. */
function ds1(w: number, h: number, cells: { wall?: number[]; orientation?: number[]; floor?: number[] }, objects: number[][] = []) {
  const name = '\\d2\\data\\global\\tiles\\act1\\town\\floor.tg1\0';
  const n = w * h;
  const words = [18, w - 1, h - 1, 0, 0, 1];
  const layers = [cells.wall ?? [], cells.orientation ?? [], cells.floor ?? [], []].flatMap((l) => Array.from({ length: n }, (_, i) => l[i] ?? 0));
  const tail = [objects.length, ...objects.flatMap((o) => [...o, 0])];
  const bytes = new Uint8Array(words.length * 4 + name.length + 8 + layers.length * 4 + tail.length * 4);
  const view = new DataView(bytes.buffer);
  let p = 0;
  for (const v of words) (view.setInt32(p, v, true), (p += 4));
  for (const c of name) bytes[p++] = c.charCodeAt(0);
  view.setInt32(p, 1, true); // wall layers
  view.setInt32(p + 4, 1, true); // floor layers
  p += 8;
  for (const v of layers) (view.setUint32(p, v >>> 0, true), (p += 4));
  for (const v of tail) (view.setInt32(p, v, true), (p += 4));
  return bytes;
}

/** A cell's tile word: drawn (prop1), sub index, main index, hidden bit. */
const word = (main: number, sub: number, hidden = false) => (0x81 | (sub << 8) | (main << 20) | (hidden ? 0x80000000 : 0)) >>> 0;

describe('DS1 presets', () => {
  test('reads cells by layer, slot and orientation', () => {
    const room = decodeDs1(
      ds1(2, 2, { wall: [0, word(5, 1), 0, word(12, 3, true)], orientation: [0, 12, 0, 1], floor: [word(0, 0), word(0, 23), 0, word(0, 7)] }, [[2, 104, 23, 13]]),
    );
    expect(room.width).toBe(2);
    expect(room.height).toBe(2);
    expect(room.files).toEqual(['act1/town/floor.dt1']);
    expect(room.floors[0].map((c) => c && `${c.main}/${c.sub}`)).toEqual(['0/0', '0/23', null, '0/7']);
    expect(room.walls[0][1]).toEqual({ main: 5, sub: 1, orientation: 12, hidden: false });
    expect(room.walls[0][3]).toMatchObject({ main: 12, sub: 3, orientation: 1, hidden: true });
    expect(room.walls[0][0]).toBeNull();
    expect(room.objects).toEqual([{ type: 2, id: 104, x: 23, y: 13 }]);
  });

  test('refuses what is not one', () => {
    expect(() => decodeDs1(new Uint8Array(64))).toThrow();
  });
});
