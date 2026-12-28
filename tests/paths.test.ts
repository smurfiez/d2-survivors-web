// Act I's dirt paths (HOR-4918): where paths.ts lays them (the same every time, from any side, never over a room),
// that every tile's dirt-edge shape meets its neighbours' along each side and corner, and that no stamp lands on one.
import { describe, expect, test } from 'vitest';
import { drawLine, JOIN, PATH_SUBS, PathNet, shapeAround, shapeOf } from '../src/game/paths.ts';
import { PLOT, siteOf, type RoomPlan } from '../src/game/presets.ts';
import { stampsIn, type StampPlan, type StampShape } from '../src/game/stamps.ts';

/** The Blood Moor's rooms: 9×9 Fallen camps and cottages in about half the plots. */
const MOOR: RoomPlan = { chance: 0.45, seed: 4918, rooms: [{ width: 9, height: 9, weight: 1 }] };
/** The Dark Wood's: 17×17 rooms as well, which leave little room round them. */
const WOOD: RoomPlan = { chance: 0.4, seed: 1234, rooms: [{ width: 17, height: 17, weight: 1 }, { width: 9, height: 9, weight: 2 }] };

/** The tiles of plots [-n, n) square. */
function* tiles(n: number) {
  for (let ty = -n * PLOT; ty < n * PLOT; ty++) for (let tx = -n * PLOT; tx < n * PLOT; tx++) yield [tx, ty] as const;
}

describe('the shapes', () => {
  test('46 dirt-edge shapes, each its own sub index of the grass, 1 to 46', () => {
    expect([...PATH_SUBS].sort((a, b) => a - b)).toEqual(Array.from({ length: 46 }, (_, i) => i + 1));
    expect(new Set(PATH_SUBS.map(shapeOf)).size).toBe(46);
  });

  test("every arrangement of a tile's neighbours has a shape, but a tile alone", () => {
    for (let m = 0; m < 256; m++) {
      const around = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ].filter((_, b) => (m >> b) & 1);
      const shape = shapeAround((x, y) => around.some(([dx, dy]) => dx === x && dy === y), 0, 0);
      const sides = shape & 15;
      expect(sides === 0 || PATH_SUBS.some((sub) => shapeOf(sub) === shape)).toBe(true);
    }
  });

  test('draws a line two tiles wide', () => {
    const marked = new Set<string>();
    drawLine(
      [
        { x: 0, y: 0 },
        { x: 4, y: 1 },
      ],
      (x, y) => marked.add(`${x},${y}`),
    );
    expect(marked.size).toBe(10);
    for (const t of ['0,0', '0,1', '4,1', '4,2']) expect(marked.has(t)).toBe(true);
  });
});

describe('where paths lie', () => {
  test('the same every time, whichever way the field is walked into', () => {
    const a = new PathNet(MOOR);
    const b = new PathNet(MOOR);
    const forward = [...tiles(3)].map(([x, y]) => a.subAt(x, y));
    const backward = [...tiles(3)].reverse().map(([x, y]) => b.subAt(x, y)).reverse();
    expect(backward).toEqual(forward);
    // Another plan lays its own.
    const c = new PathNet({ ...MOOR, seed: 4919 });
    expect([...tiles(3)].map(([x, y]) => c.subAt(x, y))).not.toEqual(forward);
  });

  test('join up across plots: a path tile on a plot edge goes on into the next', () => {
    const net = new PathNet(MOOR);
    let crossings = 0;
    for (const [tx, ty] of tiles(4)) {
      if (!net.isPath(tx, ty)) continue;
      if (tx % PLOT === 0 && net.isPath(tx - 1, ty)) crossings++;
      if (ty % PLOT === 0 && net.isPath(tx, ty - 1)) crossings++;
    }
    expect(crossings).toBeGreaterThan(10);
  });

  test('about half the neighbouring plots are joined, and most joins find a way', () => {
    for (const plan of [MOOR, WOOD]) {
      const net = new PathNet(plan);
      let pairs = 0;
      let joined = 0;
      let routed = 0;
      for (let ax = -6; ax < 6; ax++) {
        for (let ay = -6; ay < 6; ay++) {
          for (let dir = 0; dir < 2; dir++) {
            pairs++;
            if (!net.joined(ax, ay, dir)) continue;
            joined++;
            if (net.route(ax, ay, dir)) routed++;
          }
        }
      }
      expect(joined / pairs).toBeGreaterThan(JOIN - 0.1);
      expect(joined / pairs).toBeLessThan(JOIN + 0.1);
      expect(routed / joined).toBeGreaterThan(0.8);
    }
  });

  test('a run nearly always opens beside a path: the start plot crosses where it starts', () => {
    let beside = 0;
    let on = 0;
    for (let s = 0; s < 100; s++) {
      const net = new PathNet({ ...WOOD, seed: s * 7919 });
      let near = false;
      for (let tx = -6; tx <= 6; tx++) for (let ty = -6; ty <= 6; ty++) near ||= net.isPath(tx, ty);
      if (near) beside++;
      if (net.isPath(0, 0)) on++;
    }
    expect(beside).toBeGreaterThan(85);
    // On it, unless the start's plot holds a room (its paths run to the room) or none of its four joins was made.
    expect(on).toBeGreaterThan(40);
  });

  test('never over a room', () => {
    for (const plan of [MOOR, WOOD]) {
      const net = new PathNet(plan);
      for (let px = -4; px < 4; px++) {
        for (let py = -4; py < 4; py++) {
          const site = siteOf(plan, px, py);
          if (!site) continue;
          const { width, height } = plan.rooms[site.room];
          for (let ty = site.ty; ty < site.ty + height; ty++) for (let tx = site.tx; tx < site.tx + width; tx++) expect(net.isPath(tx, ty)).toBe(false);
        }
      }
    }
  });

  test("every path tile's edges meet its neighbours': side by side and at every corner", () => {
    const net = new PathNet(WOOD);
    /** Whether a tile's picture runs on into the path across a side or at a corner (grass never does). */
    const runs = (tx: number, ty: number, bit: number) => (shapeOf(net.subAt(tx, ty)) & bit) !== 0;
    let paths = 0;
    for (const [tx, ty] of tiles(3)) {
      const sub = net.subAt(tx, ty);
      // A path tile is never left as grass, and grass never takes a path's shape.
      expect(sub > 0).toBe(net.isPath(tx, ty));
      if (!sub) continue;
      paths++;
      expect(shapeOf(sub)).toBe(shapeAround((x, y) => net.isPath(x, y), tx, ty));
      // Across each side: dirt meets dirt (both run on), or the edge is grass on both.
      expect(runs(tx, ty, 2)).toBe(net.isPath(tx + 1, ty) && runs(tx + 1, ty, 8));
      expect(runs(tx, ty, 4)).toBe(net.isPath(tx, ty + 1) && runs(tx, ty + 1, 1));
      // At the corner four tiles share (this one, E, S and SE): every path tile there agrees on bare earth or not.
      const corner = [runs(tx, ty, 32), !net.isPath(tx + 1, ty) || runs(tx + 1, ty, 64), !net.isPath(tx, ty + 1) || runs(tx, ty + 1, 16), !net.isPath(tx + 1, ty + 1) || runs(tx + 1, ty + 1, 128)];
      if (corner[0]) expect(corner.every(Boolean)).toBe(true);
    }
    expect(paths).toBeGreaterThan(200);
  });
});

describe('stamps keep off paths', () => {
  const PUDDLE: StampShape = { width: 2, height: 2, covers: [0, 1, 2, 3], takes: [0, 1, 2, 3], blocks: [] };
  const TREE: StampShape = { width: 3, height: 3, covers: [5, 7], takes: [5, 7], blocks: [5, 7] };
  const stamps: StampPlan = {
    seed: 4918,
    lane: false,
    rows: [
      { chance: 100, trials: -1, max: 12, stamps: [PUDDLE] },
      { chance: 100, trials: 20, max: 12, stamps: [TREE] },
    ],
  };

  test('no stamp covers a path tile, and they still grow beside them', () => {
    const net = new PathNet(MOOR);
    let laid = 0;
    let beside = 0;
    for (let cx = -8; cx < 8; cx++) {
      for (let cy = -8; cy < 8; cy++) {
        for (const s of stampsIn(stamps, cx, cy, (tx, ty) => net.isPath(tx, ty))) {
          laid++;
          const shape = [PUDDLE, TREE][s.row];
          for (const c of shape.covers) {
            const tx = s.tx + (c % shape.width);
            const ty = s.ty + Math.floor(c / shape.width);
            expect(net.isPath(tx, ty)).toBe(false);
            if (net.isPath(tx + 1, ty) || net.isPath(tx, ty + 1) || net.isPath(tx - 1, ty) || net.isPath(tx, ty - 1)) beside++;
          }
        }
      }
    }
    expect(laid).toBeGreaterThan(500);
    expect(beside).toBeGreaterThan(0);
  });
});
