// The spatial grid's faster lookups (HOR-8382): a small integer key for the cells near the origin and a table laid out
// over the frame's cells. Every query must hand out the same items in the same order as the grid always did, keyed by
// cellKey alone, wherever the items stand: near, far, past cellKey's range (where two cells share a key) or not finite.
// And `listsNear` (HOR-9403, a monster's separation) the same cells' lists, read in turn, as `query` hands them out.
import { describe, expect, test } from 'vitest';
import { SpatialGrid } from '../src/game/grid.ts';

/** The grid as it was before HOR-8382: one Map, keyed by cellKey. */
class Reference<T extends { x: number; y: number }> {
  private cells = new Map<number, T[]>();
  readonly cellSize: number;
  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }
  clear() {
    this.cells.clear();
  }
  insert(item: T) {
    const key = cellKey(Math.floor(item.x / this.cellSize), Math.floor(item.y / this.cellSize));
    let list = this.cells.get(key);
    if (!list) this.cells.set(key, (list = []));
    list.push(item);
  }
  query(x: number, y: number, r: number, fn: (item: T) => void) {
    const size = this.cellSize;
    for (let cx = Math.floor((x - r) / size); cx <= Math.floor((x + r) / size); cx++) {
      for (let cy = Math.floor((y - r) / size); cy <= Math.floor((y + r) / size); cy++) {
        const list = this.cells.get(cellKey(cx, cy));
        if (list) for (const item of list) fn(item);
      }
    }
  }
}
const cellKey = (cx: number, cy: number) => (cx + 0x8000) * 0x10000 + (cy + 0x8000);

/** A seeded generator, so a failure plays again. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

type Item = { id: number; x: number; y: number };

/** What `listsNear` gives, read in turn as separate reads it. */
function listed(grid: SpatialGrid<Item>, q: { x: number; y: number; r: number }): number[] {
  const out: Item[][] = [];
  const n = grid.listsNear(q.x, q.y, q.r, out);
  const ids: number[] = [];
  for (let i = 0; i < n; i++) for (const it of out[i]) ids.push(it.id);
  return ids;
}

/** What each query hands out, in order, on both grids, over frames of fresh inserts. */
function same(points: (r: () => number) => { x: number; y: number }, queries: (r: () => number) => { x: number; y: number; r: number }, seed: number) {
  const r = rng(seed);
  const grid = new SpatialGrid<Item>(48);
  const ref = new Reference<Item>(48);
  for (let frame = 0; frame < 20; frame++) {
    grid.clear();
    ref.clear();
    const n = Math.floor(r() * 300);
    for (let i = 0; i < n; i++) {
      const item = { id: i, ...points(r) };
      grid.insert(item);
      ref.insert(item);
      // Now and then a query between inserts, as no caller does today: the table is laid again for the next.
      if (r() < 0.02) {
        const q = queries(r);
        const a: number[] = [];
        const b: number[] = [];
        grid.query(q.x, q.y, q.r, (it) => a.push(it.id));
        ref.query(q.x, q.y, q.r, (it) => b.push(it.id));
        expect(a).toEqual(b);
        expect(listed(grid, q)).toEqual(b);
      }
    }
    for (let k = 0; k < 60; k++) {
      const q = queries(r);
      const a: number[] = [];
      const b: number[] = [];
      grid.query(q.x, q.y, q.r, (it) => a.push(it.id));
      ref.query(q.x, q.y, q.r, (it) => b.push(it.id));
      expect(a).toEqual(b);
      expect(listed(grid, q)).toEqual(b);
    }
  }
}

describe('SpatialGrid (HOR-8382): the same items in the same order as a grid keyed by cellKey alone', () => {
  test('a field round the hero, anywhere on the map', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const r0 = rng(seed * 7);
      const cx = (r0() - 0.5) * 40000;
      const cy = (r0() - 0.5) * 40000;
      const around = (r: () => number) => ({ x: cx + (r() - 0.5) * 2400, y: cy + (r() - 0.5) * 1600 });
      same(around, (r) => ({ ...around(r), r: r() * 200 }), seed);
    }
  });

  test('items and queries far out: past the near cells, past cellKey range where its keys collide, negative', () => {
    const spots = [0, 47.9, -48, 786_000, -786_500, 1_572_864, -1_572_864, 3_145_728 + 48 * 3, 50_000_000, -50_000_000, 1e15];
    const pick = (r: () => number) => spots[Math.floor(r() * spots.length)] + (r() - 0.5) * 200;
    same((r) => ({ x: pick(r), y: pick(r) }), (r) => ({ x: pick(r), y: pick(r), r: r() * 300 }), 11);
  });

  test("a far pair cellKey names as a near cell's key shares that cell's list", () => {
    // (cx, cy + 65536) and (cx + 1, cy) share cellKey's key: (cx + 1, cy) is near; (cx, cy + 65536) is far.
    const grid = new SpatialGrid<Item>(1);
    const ref = new Reference<Item>(1);
    const items = [
      { id: 1, x: 6.5, y: 3.5 },
      { id: 2, x: 5.5, y: 3.5 + 65536 },
      { id: 3, x: 6.5, y: 3.5 },
    ];
    for (const it of items) {
      grid.insert(it);
      ref.insert(it);
    }
    for (const [x, y] of [
      [6.5, 3.5],
      [5.5, 3.5 + 65536],
    ]) {
      const a: number[] = [];
      const b: number[] = [];
      grid.query(x, y, 0.1, (it) => a.push(it.id));
      ref.query(x, y, 0.1, (it) => b.push(it.id));
      expect(a).toEqual(b);
      expect(a).toEqual([1, 2, 3]);
      expect(listed(grid, { x, y, r: 0.1 })).toEqual(b);
    }
  });

  test('items standing where no number is finite', () => {
    // Queried there too, for NaN (no cell); a query standing at infinity never ends, on either grid.
    const odd = [NaN, Infinity, -Infinity, 0, -0, 10];
    const pick = (r: () => number) => odd[Math.floor(r() * odd.length)];
    const near = [NaN, 0, -0, 10];
    const at = (r: () => number) => near[Math.floor(r() * near.length)];
    same((r) => ({ x: pick(r), y: pick(r) }), (r) => ({ x: at(r), y: at(r), r: r() * 100 }), 21);
  });

  test('a field too wide for the table reads its cells all the same', () => {
    // 0 and 4,000,000 units apart: a box of far more than the table's cells.
    const pick = (r: () => number) => (r() < 0.5 ? 0 : 400_000) + (r() - 0.5) * 300;
    same((r) => ({ x: pick(r), y: pick(r) }), (r) => ({ x: pick(r), y: pick(r), r: r() * 300 }), 31);
  });
});
