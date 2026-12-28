import { SimMath } from './simMath.ts';
/**
 * Where a border between two areas runs over the floor (HOR-163, HOR-263), kept apart from the drawing (ground.ts) so
 * it can be tested without a renderer.
 *
 * The border runs along the tile grid's corners, as D2's ground transitions do: each corner of the grid lies in the
 * last area's ground or the next one's, and a tile whose four corners don't agree is laid with the piece for its
 * corners (tools/border-tiles.ts: one of D2's transition pieces, or the next ground cut to those corners). So the edge
 * is ragged but always on the grid, never round, and neighbouring tiles always agree where they meet.
 */

/** D2 floor tiles are 160×80 diamonds: tile (tx, ty) is centred at ((tx - ty) * 80, (tx + ty) * 40). */
const HALF_W = 80;
const HALF_H = 40;

/**
 * The border between the area the hero is in and the next one (HOR-163): the last area's ground is the screen's
 * rectangle around where the move began (x, y, halfW, halfH), grown by `radius`, and the next area lies all around it,
 * as D2 lays the next area out beyond the one you're in. Game.ts shrinks it; the ground and the scenery both follow it.
 */
export interface Border {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  radius: number;
}

/**
 * How far past the border's radius the next area's ground has come in all the way. The edge runs down the middle of
 * this band (that's where the hero crosses, and the scenery changes): half of it past the radius, give or take
 * EDGE_SWAY and EDGE_GRAIN.
 */
export const BLEND_BAND = 260;
/** How ragged the edge was before HOR-263 (each tile's distance nudged by up to half of this): BORDER_SLACK's share. */
const BLEND_JITTER = 90;
/** How far the border meanders either way, in and out along its length, so it doesn't run dead straight. */
const BORDER_WAVE = 70;
/** How far past the border's line (wave and jitter and all) a tile's centre can be with none of the next area on it. */
export const BORDER_SLACK = BORDER_WAVE + BLEND_JITTER / 2;
/**
 * The edge wanders in and out by up to this much over a few tiles (bays and spurs of the next ground), and each corner
 * by up to EDGE_GRAIN more on its own (a corner of it here and there ahead of the rest). Together they stay within half
 * the band and BORDER_SLACK's jitter, so the next ground shows nowhere on screen as the border starts, and everywhere
 * once it has closed in (Game.ts).
 */
export const EDGE_SWAY = 75;
export const EDGE_GRAIN = 75;
/** The sway's scale: a bay or spur is about this many tiles across. */
const SWAY_TILES = 3;

/** A tile's corners, as bits of a corner pattern: set where the next area's ground is. */
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
export const ALL = N | E | S | W;

/**
 * How far out a point lies past a border's rectangle (negative inside it), give or take a slow wave along it: where it
 * is less than the border's radius, the last area's ground is.
 */
export function borderDistance(x: number, y: number, border: Border) {
  const dx = Math.abs(x - border.x) - border.halfW;
  const dy = Math.abs(y - border.y) - border.halfH;
  const out = dx > 0 && dy > 0 ? SimMath.hypot(dx, dy) : Math.max(dx, dy);
  return out + BORDER_WAVE * SimMath.sin(x / 210 + SimMath.sin(y / 170)) * SimMath.sin(y / 130 - x / 380 + 1.3);
}

/** Grid corner (a, b): tile (a, b)'s north corner, where it meets tiles (a - 1, b - 1), (a, b - 1) and (a - 1, b). */
export function cornerAt(a: number, b: number) {
  return { x: (a - b) * HALF_W, y: (a + b - 1) * HALF_H };
}

/** How far a grid corner's edge stands off the border's line: a slow sway over a few tiles, and a grain of its own. */
export function edgeOffset(a: number, b: number) {
  return EDGE_SWAY * (2 * smoothNoise(a / SWAY_TILES, b / SWAY_TILES) - 1) + EDGE_GRAIN * (2 * hash(a * 7 + 3, b * 11 - 5) - 1);
}

/** Whether grid corner (a, b) lies in the next area's ground. */
export function cornerInNext(a: number, b: number, border: Border) {
  const { x, y } = cornerAt(a, b);
  return borderDistance(x, y, border) + edgeOffset(a, b) > border.radius + BLEND_BAND / 2;
}

/**
 * How far a tile's corner can lie from its middle in borderDistance (80 units across, its wave's slope at most about
 * 0.5 across and 1 down) plus how far a corner's edge can stray: a tile whose middle is further than this from the edge
 * has every corner on its side.
 */
const TILE_REACH = 2 * HALF_W + EDGE_SWAY + EDGE_GRAIN;

/** Which of tile (tx, ty)'s corners lie in the next area's ground (N, E, S, W bits): 0 none, ALL every one. */
export function tileCorners(tx: number, ty: number, border: Border) {
  // Most tiles lie well to one side of the edge: no need to look at each corner.
  const past = borderDistance((tx - ty) * HALF_W, (tx + ty) * HALF_H, border) - border.radius - BLEND_BAND / 2;
  if (past > TILE_REACH) return ALL;
  if (past < -TILE_REACH) return 0;
  return cornersOfTile(tx, ty, border);
}

/** Which of tile (tx, ty)'s corners lie in the next area's ground, corner by corner. */
export function cornersOfTile(tx: number, ty: number, border: Border) {
  return (
    (cornerInNext(tx, ty, border) ? N : 0) |
    (cornerInNext(tx + 1, ty, border) ? E : 0) |
    (cornerInNext(tx + 1, ty + 1, border) ? S : 0) |
    (cornerInNext(tx, ty + 1, border) ? W : 0)
  );
}

/** How many of a pattern's corners are set. */
export function cornerCount(corners: number) {
  return (corners & 1) + ((corners >> 1) & 1) + ((corners >> 2) & 1) + ((corners >> 3) & 1);
}

/**
 * Whether a tile with these corners shows as the next area's when there's no piece for them (grounds that look alike,
 * or an extraction from before HOR-263): whole tiles, then, by most of their corners, or for two and two, by where
 * its middle lies.
 */
export function wholeTileInNext(corners: number, tx: number, ty: number, border: Border) {
  const count = cornerCount(corners);
  if (count !== 2) return count > 2;
  const x = (tx - ty) * HALF_W;
  const y = (tx + ty) * HALF_H;
  return borderDistance(x, y, border) + (edgeOffset(tx, ty) + edgeOffset(tx + 1, ty + 1)) / 2 > border.radius + BLEND_BAND / 2;
}

/** Value noise in [0, 1], smooth between whole coordinates. */
function smoothNoise(u: number, v: number) {
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  const fu = u - iu;
  const fv = v - iv;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  const top = hash(iu, iv) + (hash(iu + 1, iv) - hash(iu, iv)) * su;
  const bottom = hash(iu, iv + 1) + (hash(iu + 1, iv + 1) - hash(iu, iv + 1)) * su;
  return top + (bottom - top) * sv;
}

/** A well-mixed value in [0, 1) for a grid cell. */
export function hash(tx: number, ty: number) {
  let h = Math.imul(tx, 0x27d4eb2d) ^ Math.imul(ty, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
