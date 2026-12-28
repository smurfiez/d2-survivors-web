// The pieces a border between two grounds is laid with (HOR-263, tools/border-tiles.ts): D2's transition pieces told
// by their corners' colours, the patterns a set lacks put together from its halves, and the grounds cut to their
// corners where no set joins them, every piece meeting its neighbours along the tiles' sides.
import { describe, expect, test } from 'vitest';
import {
  ALL,
  borderPieces,
  cornersOf,
  cutQuarters,
  E,
  groundSides,
  joinHalves,
  meanOf,
  MIN_SET,
  N,
  quarterOf,
  S,
  TILE_HEIGHT,
  TILE_WIDTH,
  W,
  type Grounds,
  type Palette,
} from '../tools/border-tiles.ts';

// Index 1 a dark ground, 2 a bright one, 3 a mid grey neither is; the rest of the palette black.
const palette: Palette = Array.from({ length: 256 }, () => [0, 0, 0]);
palette[1] = [70, 50, 30];
palette[2] = [220, 225, 230];
palette[3] = [145, 137, 130];

/** A tile of one palette index, inside the diamond only. */
function plain(index: number) {
  const out = new Uint8Array(TILE_WIDTH * TILE_HEIGHT);
  for (let y = 0; y < TILE_HEIGHT; y++) for (let x = 0; x < TILE_WIDTH; x++) if (quarterOf(x, y)) out[x + y * TILE_WIDTH] = index;
  return out;
}

const dark = plain(1);
const bright = plain(2);
const ground = (pixels: Uint8Array) => ({ mean: meanOf(pixels, palette), sides: groundSides([{ pixels, weight: 1 }], palette) });
const grounds: Grounds = { a: ground(dark), b: ground(bright) };
const MIXED = Array.from({ length: ALL - 1 }, (_, i) => i + 1);

describe("a tile's quarters", () => {
  test('each corner has the quarter of the diamond around it', () => {
    expect(quarterOf(80, 3)).toBe(N);
    expect(quarterOf(156, 40)).toBe(E);
    expect(quarterOf(80, 77)).toBe(S);
    expect(quarterOf(3, 40)).toBe(W);
    // Outside the diamond: no tile's.
    expect(quarterOf(2, 2)).toBe(0);
    expect(quarterOf(157, 78)).toBe(0);
  });
});

describe('the grounds cut to their corners', () => {
  test('each corner shows the ground its bit says', () => {
    for (const corners of MIXED) {
      const piece = cutQuarters(corners, dark, bright);
      for (const [bit, x, y] of [
        [N, 80, 6],
        [E, 150, 40],
        [S, 80, 74],
        [W, 10, 40],
      ]) {
        expect(piece[x + y * TILE_WIDTH]).toBe(corners & bit ? 2 : 1);
      }
    }
  });

  test('neighbouring pieces meet along their shared side', () => {
    // The north-east side of one tile (from its N to its E corner) is the south-west side (W to S) of the tile up
    // and to the right: its W corner is this one's N, its S this one's E.
    for (const corners of MIXED) {
      const here = cutQuarters(corners, dark, bright);
      const shared = (corners & N ? W : 0) | (corners & E ? S : 0);
      for (const rest of [0, N, E, N | E]) {
        const there = cutQuarters(shared | rest, dark, bright);
        if ((shared | rest) === 0 || (shared | rest) === ALL) continue;
        for (let t = 0.04; t < 0.97; t += 0.02) {
          if (Math.abs(t - 0.5) < 0.04) continue;
          // Two pixels in from the side, in each tile.
          const hx = Math.round(80 + 80 * t);
          const hy = Math.round(40 * t) + 2;
          const tx = Math.round(80 * t);
          const ty = Math.round(40 + 40 * t) - 2;
          expect(here[hx + hy * TILE_WIDTH], `${corners}/${shared | rest} at ${t.toFixed(2)}`).toBe(there[tx + ty * TILE_WIDTH]);
        }
      }
    }
  });
});

describe("telling D2's transition pieces by their corners", () => {
  test('a piece is read as the corners it joins', () => {
    for (const corners of MIXED) expect(cornersOf(cutQuarters(corners, dark, bright), palette, grounds)).toBe(corners);
  });

  test("the grounds' own tiles, and tiles of neither, are no pieces", () => {
    expect(cornersOf(dark, palette, grounds)).toBeNull();
    expect(cornersOf(bright, palette, grounds)).toBeNull();
    expect(cornersOf(plain(3), palette, grounds)).toBeNull();
  });

  test("a piece whose sides don't run on into the grounds is none", () => {
    // Its corners are clear, but a grey seam runs along its sides.
    const piece = cutQuarters(N | E, dark, bright);
    for (let y = 0; y < TILE_HEIGHT; y++) {
      for (let x = 0; x < TILE_WIDTH; x++) {
        const depth = (1 - Math.abs((x + 0.5 - 80) / 80) - Math.abs((y + 0.5 - 40) / 40)) * 40;
        if (piece[x + y * TILE_WIDTH] && depth < 4) piece[x + y * TILE_WIDTH] = 3;
      }
    }
    expect(cornersOf(piece, palette, grounds)).toBeNull();
  });
});

describe('a set of pieces', () => {
  test('two halves make a pattern the set lacks', () => {
    const have = new Map<number, Uint8Array>([
      [0, dark],
      [ALL, bright],
    ]);
    // D2's sets are four sides, four outer corners and four inner corners: no diagonals.
    for (const corners of MIXED) if (corners !== (N | S) && corners !== (E | W)) have.set(corners, cutQuarters(corners, dark, bright));
    for (const corners of [N | S, E | W]) {
      const halves = joinHalves(corners, have);
      expect(halves).not.toBeNull();
      expect(cornersOf(halves!, palette, grounds)).toBe(corners);
    }
  });

  test("one of D2's sets lays every pattern, its halves the ones it lacks", () => {
    const set = MIXED.filter((c) => c !== (N | S) && c !== (E | W)).map((c) => ({ pixels: cutQuarters(c, dark, bright), rarity: 1, set: 'snow 6' }));
    const pieces = borderPieces(grounds, dark, bright, set, palette)!;
    expect(new Set(pieces.map((p) => p.corners))).toEqual(new Set(MIXED));
    expect(pieces.filter((p) => p.kind === 'd2')).toHaveLength(12);
    expect(pieces.filter((p) => p.kind === 'halves').map((p) => p.corners).sort()).toEqual([N | S, E | W].sort());
  });

  test('a few look-alike tiles from here and there make no set: the grounds are cut instead', () => {
    const strays = MIXED.slice(0, MIN_SET).map((c, i) => ({ pixels: cutQuarters(c, dark, bright), rarity: 1, set: `stray ${i}` }));
    const pieces = borderPieces(grounds, dark, bright, strays, palette)!;
    expect(pieces).toHaveLength(MIXED.length);
    expect(pieces.every((p) => p.kind === 'cut')).toBe(true);
  });

  test('grounds that look alike need no pieces', () => {
    expect(borderPieces({ a: grounds.a, b: grounds.a }, dark, dark, [], palette)).toBeNull();
  });
});
