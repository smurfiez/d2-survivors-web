/**
 * The tiles a border between two areas' grounds is laid with (HOR-263): D2's own transition pieces where a tile set
 * has them, else the next ground cut to the corners of the tile it has reached.
 *
 * A border runs along the tiles' corners (src/game/borderEdge.ts): each corner of the grid lies in the last area's
 * ground (A) or the next one's (B), and a tile whose four corners don't agree takes the piece for its corners. That's
 * how D2's transition sets are drawn: the 12 pieces of snow running into mud are the four sides (two corners of mud),
 * the four outer corners (one) and the four inner corners (three). This finds them by colour, so it needs no table of
 * D2's main and sub indexes: each corner's quarter of a tile has to be clearly one ground or the other, and every side
 * whose two corners are the same ground has to run on into that ground's own tiles, as tools/extract-tiles.ts' seam
 * filter checks sprinkled tiles.
 */

export const TILE_WIDTH = 160;
export const TILE_HEIGHT = 80;
export type Palette = number[][];
type Rgb = [number, number, number];
/** The average colour along each of a tile's four sides: NW, NE, SE, SW. */
export type Sides = Rgb[];

/** A tile's corners, as bits of a corner pattern: set where the next area's ground is. */
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
/** All four corners in the next ground; 0 is all in the last. */
export const ALL = 15;
/** The corners at either end of each side, in Sides' order. */
const SIDE_CORNERS = [W | N, N | E, E | S, S | W];

/** The strip along each side that's compared: this many pixels deep (vertically). */
const SEAM_DEPTH = 4;
/** How much of a corner's quarter is looked at: within this (as a share of the half diagonal) of the corner. */
const CORNER_REACH = 0.45;
/** A corner is one ground when at least this share of its quarter's pixels are nearer that ground's colour. */
const CORNER_CLEAR = 0.72;
/** How far apart (RGB) two grounds' colours must be for transition pieces between them to be found by colour. */
export const DISTINCT = 30;
/** How close (RGB) two grounds' sides are when their tiles meet unseen: as tools/extract-tiles.ts' SEAM_LIMIT. */
export const ALIKE = 12;
/** How far a side of a transition piece may stray from the ground it runs into (as SEAM_LIMIT for sprinkled tiles). */
export const JOIN_LIMIT = 16;

/** The corner whose quarter of the diamond a pixel lies in (the quarters meet at the middles of the sides), or 0. */
export function quarterOf(x: number, y: number) {
  const u = (x + 0.5 - TILE_WIDTH / 2) / (TILE_WIDTH / 2);
  const v = (y + 0.5 - TILE_HEIGHT / 2) / (TILE_HEIGHT / 2);
  if (Math.abs(u) + Math.abs(v) > 1) return 0;
  return u + v < 0 ? (u - v > 0 ? N : W) : u - v > 0 ? E : S;
}

/** The average colour along each of a tile's sides (its pixels as palette indices, 0 transparent). */
export function sidesOf(pixels: Uint8Array, palette: Palette): Sides {
  const sums = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      const dx = (x + 0.5 - TILE_WIDTH / 2) / (TILE_WIDTH / 2);
      const dy = (y + 0.5 - TILE_HEIGHT / 2) / (TILE_HEIGHT / 2);
      const depth = (1 - Math.abs(dx) - Math.abs(dy)) * (TILE_HEIGHT / 2);
      if (depth < 0.5 || depth > SEAM_DEPTH) continue;
      const index = pixels[x + y * TILE_WIDTH];
      if (!index) continue;
      const side = (dy < 0 ? 0 : 2) + (dx < 0 === dy < 0 ? 0 : 1);
      const [r, g, b] = palette[index];
      const s = sums[side];
      s[0] += r;
      s[1] += g;
      s[2] += b;
      s[3]++;
    }
  }
  return sums.map(([r, g, b, n]) => [r / (n || 1), g / (n || 1), b / (n || 1)]);
}

/** A ground's sides: its tiles' averaged, each by its weight. */
export function groundSides(tiles: { pixels: Uint8Array; weight: number }[], palette: Palette): Sides {
  const total = tiles.reduce((n, t) => n + t.weight, 0) || 1;
  const out: Sides = [0, 1, 2, 3].map(() => [0, 0, 0]);
  for (const { pixels, weight } of tiles) sidesOf(pixels, palette).forEach((side, i) => side.forEach((c, k) => (out[i][k] += (c * weight) / total)));
  return out;
}

/** The average colour of a ground's tile. */
export function meanOf(pixels: Uint8Array, palette: Palette): Rgb {
  const sum = [0, 0, 0, 0];
  pixels.forEach((index) => {
    if (!index) return;
    const [r, g, b] = palette[index];
    sum[0] += r;
    sum[1] += g;
    sum[2] += b;
    sum[3]++;
  });
  return [sum[0] / (sum[3] || 1), sum[1] / (sum[3] || 1), sum[2] / (sum[3] || 1)];
}

const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The two grounds a border runs between: each one's average colour and its sides. */
export interface Grounds {
  a: { mean: Rgb; sides: Sides };
  b: { mean: Rgb; sides: Sides };
}

/** Whether two grounds are far enough apart in colour for transition pieces between them to be told apart. */
export function distinct({ a, b }: Grounds) {
  return distance(a.mean, b.mean) >= DISTINCT;
}

/** Whether two grounds' tiles meet as well as a ground's own variants do: the border between them doesn't show. */
export function alike({ a, b }: Grounds) {
  return a.sides.every((side, i) => distance(side, b.sides[i]) <= ALIKE);
}

/**
 * A tile's corner pattern if it's a transition piece between the two grounds (every corner clearly one or the other,
 * not all the same one, every side whose corners agree running on into that ground), else null.
 */
export function cornersOf(pixels: Uint8Array, palette: Palette, grounds: Grounds): number | null {
  const near = new Map<number, [number, number]>([
    [N, [0, 0]],
    [E, [0, 0]],
    [S, [0, 0]],
    [W, [0, 0]],
  ]);
  const vertex: Record<number, [number, number]> = { [N]: [0, -1], [E]: [1, 0], [S]: [0, 1], [W]: [-1, 0] };
  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      const index = pixels[x + y * TILE_WIDTH];
      const corner = quarterOf(x, y);
      if (!index || !corner) continue;
      const u = (x + 0.5 - TILE_WIDTH / 2) / (TILE_WIDTH / 2);
      const v = (y + 0.5 - TILE_HEIGHT / 2) / (TILE_HEIGHT / 2);
      const [vu, vv] = vertex[corner];
      if (Math.abs(u - vu) + Math.abs(v - vv) > CORNER_REACH) continue;
      const colour = palette[index];
      const count = near.get(corner)!;
      count[0]++;
      if (distance(colour, grounds.b.mean) < distance(colour, grounds.a.mean)) count[1]++;
    }
  }
  let corners = 0;
  for (const [corner, [all, b]] of near) {
    if (!all) return null;
    const share = b / all;
    if (share >= CORNER_CLEAR) corners |= corner;
    else if (share > 1 - CORNER_CLEAR) return null;
  }
  if (corners === 0 || corners === ALL) return null;
  const sides = sidesOf(pixels, palette);
  for (let i = 0; i < 4; i++) {
    const ends = corners & SIDE_CORNERS[i];
    if (ends !== 0 && ends !== SIDE_CORNERS[i]) continue;
    const ground = ends ? grounds.b : grounds.a;
    if (distance(sides[i], ground.sides[i]) > JOIN_LIMIT) return null;
  }
  return corners;
}

/**
 * A piece for a corner pattern D2's set lacks (most have no diagonals: mud at two opposite corners), put together
 * from two halves of others: the top and bottom halves (cut between the west and east corners) of pieces that agree
 * with it on the corners in each, or else the left and right halves. `have` holds the pieces there are by pattern,
 * with the two grounds' own tiles at 0 and ALL. Null if no two halves fit.
 */
export function joinHalves(corners: number, have: Map<number, Uint8Array>): Uint8Array | null {
  const cuts = [
    { first: N | E | W, second: S | E | W, inFirst: (_x: number, y: number) => y < TILE_HEIGHT / 2 },
    { first: W | N | S, second: E | N | S, inFirst: (x: number) => x < TILE_WIDTH / 2 },
  ];
  for (const { first, second, inFirst } of cuts) {
    const find = (keep: number) => {
      // The fewest other corners changed: a piece that agrees on every corner but the far one, the far one as the
      // pattern has it first.
      const far = ALL & ~keep;
      for (const c of [(corners & keep) | (corners & far), (corners & keep) | (~corners & far)]) {
        if (c !== corners && have.has(c)) return have.get(c)!;
      }
      return null;
    };
    const one = find(first);
    const two = find(second);
    if (!one || !two) continue;
    const out = new Uint8Array(TILE_WIDTH * TILE_HEIGHT);
    for (let y = 0; y < TILE_HEIGHT; y++) {
      for (let x = 0; x < TILE_WIDTH; x++) out[x + y * TILE_WIDTH] = (inFirst(x, y) ? one : two)[x + y * TILE_WIDTH];
    }
    return out;
  }
  return null;
}

/**
 * How far the line between two quarters of a cut piece wanders off straight, at the tile's middle (as a share of the
 * half diagonal): nothing where it meets the tile's sides, so neighbouring pieces always meet there.
 */
const CUT_RAGGED = 0.55;

/**
 * Where a tile set has no transition pieces: the last ground's tile with the next one's laid over the quarters of
 * the corners it has reached, so the border runs on the grid by half tiles. The lines between quarters run from the
 * middles of the tile's sides to its middle, as the quarters' do, but ragged on the way (hard-edged, as D2's tiles
 * are): the pieces meet their neighbours exactly where the sides do, and the front doesn't run in ruled lines.
 */
export function cutQuarters(corners: number, a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(TILE_WIDTH * TILE_HEIGHT);
  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      const i = x + y * TILE_WIDTH;
      const u = (x + 0.5 - TILE_WIDTH / 2) / (TILE_WIDTH / 2);
      const v = (y + 0.5 - TILE_HEIGHT / 2) / (TILE_HEIGHT / 2);
      const depth = 1 - Math.abs(u) - Math.abs(v);
      if (depth < -0.05) continue;
      // The quarters are split by the lines u + v = 0 and u - v = 0; each is nudged by noise of its own, the more the
      // deeper inside the tile (none at its sides).
      const nudge = CUT_RAGGED * Math.max(0, depth);
      const across = u + v + nudge * roughNoise(x, y, corners * 2);
      const down = u - v + nudge * roughNoise(x, y, corners * 2 + 1);
      const quarter = across < 0 ? (down > 0 ? N : W) : down > 0 ? E : S;
      out[i] = corners & quarter ? b[i] : a[i];
    }
  }
  return out;
}

/** Noise in [-1, 1] over a tile's pixels, coarse with some fine grain (the vertical doubled, as on the floor). */
function roughNoise(x: number, y: number, seed: number) {
  const octave = (scale: number, s: number) => valueNoise(x / scale, (y * 2) / scale, seed * 3 + s);
  return 2 * (0.55 * octave(22, 0) + 0.3 * octave(9, 1) + 0.15 * octave(3.5, 2)) - 1;
}

function valueNoise(u: number, v: number, seed: number) {
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  const su = smooth(u - iu);
  const sv = smooth(v - iv);
  const at = (p: number, q: number) => mix(p, q, seed);
  const top = at(iu, iv) + (at(iu + 1, iv) - at(iu, iv)) * su;
  const bottom = at(iu, iv + 1) + (at(iu + 1, iv + 1) - at(iu, iv + 1)) * su;
  return top + (bottom - top) * sv;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** A well-mixed value in [0, 1) for a lattice point and a seed. */
function mix(p: number, q: number, seed: number) {
  let h = Math.imul(p, 0x27d4eb2d) ^ Math.imul(q, 0x165667b1) ^ Math.imul(seed + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

export interface BorderPiece {
  corners: number;
  pixels: Uint8Array;
  /** Where it's from: one of D2's transition pieces, two halves of them, or the next ground cut to its corners. */
  kind: 'd2' | 'halves' | 'cut';
  rarity: number;
}

/**
 * Every mixed corner pattern's pieces for a border from ground A to ground B, or null when the grounds look alike
 * (their tiles' sides meet as well as a ground's own variants do, so whole tiles of each make the border).
 *
 * D2's transition pieces come from `candidates`: a set is the pieces of one DT1 main index (D2 keeps a set together:
 * snow running into mud is snow.dt1's main index 6, subs 1-12), and only a set with most of the patterns is used, not
 * a few look-alike tiles from here and there. Up to `variants` of each pattern are kept, the commonest; the patterns
 * the set lacks are put together from its halves. Where no set joins the grounds, every pattern is the grounds cut to
 * their corners.
 */
export function borderPieces(
  grounds: Grounds,
  a: Uint8Array,
  b: Uint8Array,
  candidates: { pixels: Uint8Array; rarity: number; set: string }[],
  palette: Palette,
  variants = 2,
): BorderPiece[] | null {
  if (alike(grounds)) return null;
  const sets = new Map<string, Map<number, BorderPiece[]>>();
  if (distinct(grounds)) {
    for (const { pixels, rarity, set } of candidates) {
      const corners = cornersOf(pixels, palette, grounds);
      if (corners === null) continue;
      if (!sets.has(set)) sets.set(set, new Map());
      const found = sets.get(set)!;
      found.set(corners, [...(found.get(corners) ?? []), { corners, pixels, kind: 'd2', rarity }]);
    }
  }
  const best = [...sets.values()].reduce<Map<number, BorderPiece[]> | null>((top, found) => (found.size > (top?.size ?? 0) ? found : top), null);
  const found = best && best.size >= MIN_SET ? best : new Map<number, BorderPiece[]>();
  const out: BorderPiece[] = [];
  const have = new Map<number, Uint8Array>([
    [0, a],
    [ALL, b],
  ]);
  for (const [corners, list] of found) {
    list.sort((p, q) => q.rarity - p.rarity);
    out.push(...list.slice(0, variants));
    have.set(corners, list[0].pixels);
  }
  for (let corners = 1; corners < ALL; corners++) {
    if (found.has(corners)) continue;
    const halves = found.size ? joinHalves(corners, have) : null;
    out.push(halves ? { corners, pixels: halves, kind: 'halves', rarity: 1 } : { corners, pixels: cutQuarters(corners, a, b), kind: 'cut', rarity: 1 });
  }
  return out;
}

/** How many of the 14 mixed patterns a set must have for its pieces to be used: D2's have 12. */
export const MIN_SET = 8;
