// lvlsub.txt's stamps (HOR-4917): the sub-DS1 groups the extraction cuts them from, where stamps.ts lays them (only on
// untouched ground, inside their cell, off rooms and reserved tiles, leaned by region), and that the Dark Wood's
// stands, a dozen trees a cell, never wall the hero or a swarm in.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { decodeDs1 } from '../src/d2/ds1.ts';
import { CELL, cellMeets, LEAN, leanOf, START_CLEAR, stampsIn, type StampPlan, type StampShape } from '../src/game/stamps.ts';

/** A version 18 sub-DS1 (random substitution) of `w`×`h` cells, its floor layer, and its groups (x, y, w, h, variants). */
function subDs1(w: number, h: number, floor: number[], groups: number[][]) {
  const name = '\\d2\\data\\global\\tiles\\act1\\outdoors\\puddle.tg1\0';
  const n = w * h;
  // Version, size, act, substitution method 2, one file.
  const words = [18, w - 1, h - 1, 0, 2, 1];
  // Wall and orientation, floor, shadow, the group tags.
  const layers = [[], [], floor, [], []].flatMap((l) => Array.from({ length: n }, (_, i) => l[i] ?? 0));
  // No objects; then version 18's unknown word, and the groups.
  const tail = [0, 0, groups.length, ...groups.flat()];
  const bytes = new Uint8Array(words.length * 4 + name.length + 8 + layers.length * 4 + tail.length * 4);
  const view = new DataView(bytes.buffer);
  let p = 0;
  for (const v of words) (view.setInt32(p, v, true), (p += 4));
  for (const c of name) bytes[p++] = c.charCodeAt(0);
  view.setInt32(p, 1, true);
  view.setInt32(p + 4, 1, true);
  p += 8;
  for (const v of layers) (view.setUint32(p, v >>> 0, true), (p += 4));
  for (const v of tail) (view.setInt32(p, v, true), (p += 4));
  return bytes;
}

const word = (main: number, sub: number) => (0x81 | (sub << 8) | (main << 20)) >>> 0;

describe('sub-DS1 groups', () => {
  test('reads each substitution group and its variants after the objects', () => {
    const file = decodeDs1(subDs1(4, 3, [word(17, 1), word(17, 2), 0, word(18, 0)], [
      [0, 0, 2, 1, 0],
      [3, 0, 1, 3, 2],
    ]));
    expect(file.groups).toEqual([
      { x: 0, y: 0, width: 2, height: 1, variants: 0 },
      { x: 3, y: 0, width: 1, height: 3, variants: 2 },
    ]);
    expect(file.floors[0][1]).toMatchObject({ main: 17, sub: 2 });
  });
});

/** A puddle of 2×2 cells, every cell its own. */
const PUDDLE: StampShape = { width: 2, height: 2, covers: [0, 1, 2, 3], takes: [0, 1, 2, 3], blocks: [] };
/** D2's Trees.ds1 stand: a 3×3 box whose tree stands on two cells, both blocking. */
const TREE: StampShape = { width: 3, height: 3, covers: [5, 7], takes: [5, 7], blocks: [5, 7] };

const plan = (rows: StampPlan['rows'], lane = false): StampPlan => ({ rows, seed: 4917, lane });
const cells = (n: number) => Array.from({ length: (2 * n) ** 2 }, (_, i) => [(i % (2 * n)) - n, Math.floor(i / (2 * n)) - n] as const);
/** The tiles a laid stamp's cells in `which` are on. */
const tilesOf = (shape: StampShape, tx: number, ty: number, which: number[]) => which.map((c) => [tx + (c % shape.width), ty + Math.floor(c / shape.width)] as const);

describe('which cells are laid', () => {
  test("a cell's diamond meets a rectangle only where it reaches it", () => {
    // Cell (0, 0) spans tiles 0-7 each way: its middle is at world (0, 280), its corners 640 across and 320 up and down.
    expect(cellMeets(0, 0, -10, 270, 10, 290)).toBe(true);
    expect(cellMeets(0, 0, 600, -50, 700, -30)).toBe(false);
    expect(cellMeets(0, 0, 630, 270, 700, 290)).toBe(true);
    expect(cellMeets(0, 0, -700, 590, -650, 650)).toBe(false);
    // The next cell along tx lies down and to the right.
    expect(cellMeets(1, 0, 630, 590, 650, 610)).toBe(true);
  });
});

describe('where stamps lie', () => {
  const puddles = plan([{ chance: 90, trials: 20, max: 8, stamps: [PUDDLE] }]);

  test('a cell always lays the same stamps', () => {
    for (const [cx, cy] of cells(3)) expect(stampsIn(puddles, cx, cy)).toEqual(stampsIn(puddles, cx, cy));
  });

  test('a stamp ends inside its cell, a tile in from its top sides, as D2 places them in a room', () => {
    for (const [cx, cy] of cells(4)) {
      for (const s of stampsIn(puddles, cx, cy)) {
        expect(s.tx - cx * CELL).toBeGreaterThanOrEqual(1);
        expect(s.ty - cy * CELL).toBeGreaterThanOrEqual(1);
        expect(s.tx - cx * CELL + PUDDLE.width).toBeLessThanOrEqual(CELL);
        expect(s.ty - cy * CELL + PUDDLE.height).toBeLessThanOrEqual(CELL);
      }
    }
  });

  test('a stamp only covers ground no earlier stamp has taken', () => {
    for (const [cx, cy] of cells(4)) {
      const seen = new Set<string>();
      for (const s of stampsIn(puddles, cx, cy)) {
        for (const [tx, ty] of tilesOf(PUDDLE, s.tx, s.ty, PUDDLE.covers)) {
          expect(seen.has(`${tx},${ty}`)).toBe(false);
          seen.add(`${tx},${ty}`);
        }
      }
    }
  });

  test('nothing covers a tile a room or a path has taken', () => {
    const taken = (tx: number, ty: number) => (tx + ty) % 3 === 0;
    let laid = 0;
    for (const [cx, cy] of cells(4)) {
      for (const s of stampsIn(puddles, cx, cy, taken)) {
        laid++;
        for (const [tx, ty] of tilesOf(PUDDLE, s.tx, s.ty, PUDDLE.covers)) expect(taken(tx, ty)).toBe(false);
      }
    }
    // A 2×2 puddle always meets a taken diagonal: none fits.
    expect(laid).toBe(0);
    const half = (tx: number) => tx % CELL < 4;
    for (const [cx, cy] of cells(4)) for (const s of stampsIn(puddles, cx, cy, half)) expect(half(s.tx) || half(s.tx + 1)).toBe(false);
  });

  test("a row's chance and its Max: none at 0%, at most Max a cell", () => {
    for (const [cx, cy] of cells(3)) {
      expect(stampsIn(plan([{ chance: 0, trials: 20, max: 8, stamps: [PUDDLE] }]), cx, cy)).toEqual([]);
      expect(stampsIn(plan([{ chance: 100, trials: 20, max: 3, stamps: [PUDDLE] }]), cx, cy).length).toBeLessThanOrEqual(3);
    }
  });

  test('Trials -1 tries every spot: a 1×1 stone always finds one while the cell has room', () => {
    const stone: StampShape = { width: 1, height: 1, covers: [0], takes: [0], blocks: [] };
    const every = plan([{ chance: 1000, trials: -1, max: 49, stamps: [stone] }]);
    for (const [cx, cy] of cells(2)) expect(stampsIn(every, cx, cy).length).toBe(49);
  });

  test('blocking stamps keep off the run start', () => {
    const stands = plan([{ chance: 100, trials: 20, max: 12, stamps: [TREE] }]);
    for (const [cx, cy] of cells(2)) {
      for (const s of stampsIn(stands, cx, cy)) {
        for (const [tx, ty] of tilesOf(TREE, s.tx, s.ty, TREE.blocks)) expect(Math.abs(tx) <= START_CLEAR && Math.abs(ty) <= START_CLEAR).toBe(false);
      }
    }
  });

  test('regions lean their chances together: thick stretches and open ground', () => {
    const half = plan([{ chance: 50, trials: 20, max: 8, stamps: [PUDDLE] }]);
    const regions: number[] = [];
    for (let rx = -4; rx < 4; rx++) {
      for (let ry = -4; ry < 4; ry++) {
        let n = 0;
        for (let i = 0; i < LEAN; i++) for (let j = 0; j < LEAN; j++) n += stampsIn(half, rx * LEAN + i, ry * LEAN + j).length;
        regions.push(n);
        // Every cell of a region leans alike.
        expect(leanOf(half, rx * LEAN, ry * LEAN)).toBe(leanOf(half, rx * LEAN + LEAN - 1, ry * LEAN + LEAN - 1));
      }
    }
    expect(Math.max(...regions)).toBeGreaterThan(3 * Math.max(1, Math.min(...regions)));
  });
});

// The Dark Wood: Trees 100%, 20 trials, up to 12 a cell. Walked on the floor (tile space, where a tile is 113 floor
// units across: 160×80 on screen, its depth doubled), every blocking cell a circle on its tile's middle.
const TILE = Math.hypot(80, 80);
/** A body as wide as the biggest walkers' push-out (scenery.ts collide: 0.7 of a big monster's radius). */
const BODY = 40;
const STEP = 0.125;

/** The samples (STEP of a tile apart) a body can stand on over `n`×`n` cells from (0, 0), and those it can walk to from the start. */
function walk(woods: StampPlan, shapes: StampShape[], radius: (stamp: number, cell: number) => number, n: number) {
  const size = Math.round((n * CELL) / STEP);
  const free = new Uint8Array(size * size).fill(1);
  for (let cx = 0; cx < n; cx++) {
    for (let cy = 0; cy < n; cy++) {
      for (const s of stampsIn(woods, cx, cy)) {
        const shape = shapes[s.stamp];
        for (const c of shape.blocks) {
          const [tx, ty] = [s.tx + (c % shape.width), s.ty + Math.floor(c / shape.width)];
          const reach = (radius(s.stamp, c) + BODY) / TILE;
          for (let i = Math.max(0, Math.floor((tx - reach + 0.5) / STEP)); i <= Math.min(size - 1, Math.ceil((tx + reach + 0.5) / STEP)); i++) {
            for (let j = Math.max(0, Math.floor((ty - reach + 0.5) / STEP)); j <= Math.min(size - 1, Math.ceil((ty + reach + 0.5) / STEP)); j++) {
              if (Math.hypot(i * STEP - 0.5 - tx, j * STEP - 0.5 - ty) < reach) free[j * size + i] = 0;
            }
          }
        }
      }
    }
  }
  const reached = new Uint8Array(size * size);
  const queue = [0];
  reached[0] = 1;
  while (queue.length) {
    const p = queue.pop()!;
    const i = p % size;
    const j = (p - i) / size;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di;
      const b = j + dj;
      const q = b * size + a;
      if (a < 0 || b < 0 || a >= size || b >= size || reached[q] || !free[q]) continue;
      reached[q] = 1;
      queue.push(q);
    }
  }
  /** The samples on a cell edge's lane: the line between its last tile and the next cell's first. */
  const lane: number[] = [];
  for (let k = 1; k < n; k++) for (let j = 0; j < size; j++) lane.push(j * size + Math.round((k * CELL) / STEP), Math.round((k * CELL) / STEP) * size + j);
  const count = (a: Uint8Array) => a.reduce((sum, v) => sum + v, 0);
  return { free: count(free), reached: count(reached), laneBlocked: lane.filter((q) => !free[q]).length, laneCut: lane.filter((q) => !reached[q]).length };
}

describe("the Dark Wood's lanes", () => {
  const woods = (lane: boolean) => plan([{ chance: 100, trials: 20, max: 12, stamps: [TREE] }], lane);

  test('a lane two tiles wide runs along every cell edge, and all the open floor joins up', () => {
    const { free, reached, laneBlocked, laneCut } = walk(woods(true), [TREE], () => 56, 8);
    expect(laneBlocked).toBe(0);
    expect(laneCut).toBe(0);
    // Pockets ringed by trees inside a cell are few: nearly all the floor a body fits on is reachable.
    expect(reached / free).toBeGreaterThan(0.95);
  });

  test("without it, D2's own placing cuts the cell edges", () => {
    expect(walk(woods(false), [TREE], () => 56, 8).laneBlocked).toBeGreaterThan(0);
  });

  // The extracted Dark Wood, when this checkout has public/d2: its own stands and their blocking circles.
  const manifest = join(import.meta.dirname, '..', 'public', 'd2', 'scenery.json');
  const wood = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')).sets?.wood?.stamps : null;
  test.skipIf(!wood)("the extracted Dark Wood's stamps keep the lanes and the floor joined", () => {
    type Extracted = Omit<StampShape, 'blocks'> & { blocks: { cell: number; radius: number }[] };
    const rows: StampPlan['rows'] = wood.rows.map((r: Omit<StampPlan['rows'][number], 'stamps'> & { stamps: Extracted[] }) => ({
      ...r,
      stamps: r.stamps.map((s) => ({ ...s, blocks: s.blocks.map((b) => b.cell) })),
    }));
    expect(wood.lane).toBe(true);
    // One row at a time is enough to walk: the trees' (the others are stones and puddles, a few blocking).
    rows.forEach((row, r) => {
      const radii = wood.rows[r].stamps.map((s: { blocks: { cell: number; radius: number }[] }) => new Map(s.blocks.map((b) => [b.cell, b.radius])));
      const { free, reached, laneBlocked } = walk(plan([{ ...row, chance: 100 }], true), row.stamps, (stamp, cell) => radii[stamp].get(cell) ?? 0, 6);
      expect(laneBlocked).toBe(0);
      expect(reached / free).toBeGreaterThan(0.9);
    });
  });
});
