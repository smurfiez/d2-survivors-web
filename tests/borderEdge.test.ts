// Where a border between two areas' grounds runs (HOR-263): along the tile grid's corners, ragged, and never showing
// on screen before it starts closing in, nor leaving any of the last ground once it has closed.
import { describe, expect, test } from 'vitest';
import {
  ALL,
  BLEND_BAND,
  BORDER_SLACK,
  cornerAt,
  cornerCount,
  cornerInNext,
  cornersOfTile,
  E,
  EDGE_GRAIN,
  EDGE_SWAY,
  edgeOffset,
  N,
  S,
  tileCorners,
  W,
  wholeTileInNext,
  type Border,
} from '../src/game/borderEdge.ts';

/** The tiles whose diamonds overlap a screen of halfW × halfH around (x, y). */
function tilesOnScreen(x: number, y: number, halfW: number, halfH: number) {
  const out: [number, number][] = [];
  for (let row = Math.floor((y - halfH) / 40) - 1; row <= Math.ceil((y + halfH) / 40) + 1; row++) {
    for (let col = Math.floor((x - halfW) / 80) - 1; col <= Math.ceil((x + halfW) / 80) + 1; col++) {
      if ((row + col) & 1) continue;
      out.push([(col + row) / 2, (row - col) / 2]);
    }
  }
  return out;
}

/** A border as Game.borderAround lays one around a hero at (x, y) on a 1280×800 screen. */
const around = (x: number, y: number, radius = BORDER_SLACK + 80): Border => ({ x, y, halfW: 640, halfH: 400, radius });

describe('the grid corners a border runs along', () => {
  test('a corner is where its four tiles meet', () => {
    // Tile (tx, ty) is centred at ((tx - ty) * 80, (tx + ty) * 40); its north corner half a tile above that.
    expect(cornerAt(0, 0)).toEqual({ x: 0, y: -40 });
    expect(cornerAt(1, 0)).toEqual({ x: 80, y: 0 });
    expect(cornerAt(1, 1)).toEqual({ x: 0, y: 40 });
    expect(cornerAt(0, 1)).toEqual({ x: -80, y: 0 });
  });

  test("a tile far from the edge is taken as all one side without looking at its corners, rightly", () => {
    for (const radius of [-900, -300, 0, 200]) {
      const border = around(-55, 140, radius);
      for (let tx = -25; tx <= 25; tx++) for (let ty = -25; ty <= 25; ty++) expect(tileCorners(tx, ty, border)).toBe(cornersOfTile(tx, ty, border));
    }
  });

  test('neighbouring tiles always agree on the corners they share', () => {
    const border = around(37, -12, -150);
    for (let tx = -12; tx <= 12; tx++) {
      for (let ty = -12; ty <= 12; ty++) {
        const here = tileCorners(tx, ty, border);
        const has = (corners: number, bit: number) => (corners & bit) !== 0;
        // Tile (tx + 1, ty) lies to the lower right: its N and W corners are this one's E and S.
        const right = tileCorners(tx + 1, ty, border);
        expect(has(right, N)).toBe(has(here, E));
        expect(has(right, W)).toBe(has(here, S));
        // Tile (tx, ty + 1) lies to the lower left: its N and E corners are this one's W and S.
        const left = tileCorners(tx, ty + 1, border);
        expect(has(left, N)).toBe(has(here, W));
        expect(has(left, E)).toBe(has(here, S));
      }
    }
  });

  test("the edge strays from the border's line by its sway and grain at most", () => {
    for (let a = -40; a <= 40; a++) {
      for (let b = -40; b <= 40; b++) expect(Math.abs(edgeOffset(a, b))).toBeLessThanOrEqual(EDGE_SWAY + EDGE_GRAIN);
    }
  });
});

describe('a border closing in', () => {
  test('as it starts, none of the next ground is on screen', () => {
    for (const [x, y] of [
      [0, 0],
      [1234, -567],
      [-4000, 2900],
    ]) {
      const border = around(x, y);
      // The next ground in a tile lies within its corners' quarters: half a tile across and down from the corner.
      for (let row = Math.floor((y - 400) / 40) - 2; row <= Math.ceil((y + 400) / 40) + 2; row++) {
        for (let col = Math.floor((x - 640) / 80) - 2; col <= Math.ceil((x + 640) / 80) + 2; col++) {
          if (!((row + col) & 1)) continue;
          const a = (col + row + 1) / 2;
          const b = (row + 1 - col) / 2;
          const at = cornerAt(a, b);
          const reach = Math.max(Math.abs(at.x - x) - 640 - 80, Math.abs(at.y - y) - 400 - 40);
          if (reach < 0) expect(cornerInNext(a, b, border)).toBe(false);
        }
      }
    }
  });

  test('once it has closed in, all of the screen is the next ground', () => {
    const x = 210;
    const y = -90;
    const border = around(x, y, -Math.min(640, 400) - BORDER_SLACK - BLEND_BAND);
    for (const [tx, ty] of tilesOnScreen(x, y, 640, 400)) expect(tileCorners(tx, ty, border)).toBe(ALL);
  });

  test('halfway, the edge crosses the screen ragged, not in a ruled line', () => {
    const border = around(0, 0, -200);
    // Down the screen's right side, where the edge runs north to south: where along each row of corners it falls.
    const fronts = new Set<number>();
    for (let row = -9; row <= 9; row++) {
      for (let col = 0; col <= 10; col++) {
        if (!((row + col) & 1)) continue;
        if (cornerInNext((col + row + 1) / 2, (row + 1 - col) / 2, border)) {
          fronts.add(col);
          break;
        }
      }
    }
    expect(fronts.size).toBeGreaterThanOrEqual(3);
    // And there are tiles with every kind of corner pattern along it, not just straight runs.
    const patterns = new Set<number>();
    for (const [tx, ty] of tilesOnScreen(0, 0, 640, 400)) patterns.add(tileCorners(tx, ty, border));
    expect(patterns.has(0)).toBe(true);
    expect(patterns.has(ALL)).toBe(true);
    expect(patterns.size).toBeGreaterThanOrEqual(8);
  });
});

describe('whole tiles, where there are no pieces', () => {
  test('a tile goes by most of its corners', () => {
    const border = around(0, 0);
    expect(cornerCount(0)).toBe(0);
    expect(cornerCount(ALL)).toBe(4);
    expect(cornerCount(N | S)).toBe(2);
    expect(wholeTileInNext(N, 3, 4, border)).toBe(false);
    expect(wholeTileInNext(N | E | S, 3, 4, border)).toBe(true);
    expect(wholeTileInNext(ALL, 3, 4, border)).toBe(true);
  });

  test('two and two goes by where the middle is', () => {
    // Far inside the last area's ground, and far out in the next one's.
    expect(wholeTileInNext(N | E, 0, 0, around(0, 0, 5000))).toBe(false);
    expect(wholeTileInNext(N | E, 0, 0, around(0, 0, -5000))).toBe(true);
  });
});
