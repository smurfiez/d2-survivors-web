// D2's outdoor presets (lvlprest.txt's DS1 rooms: the Fallen camps, cottages, desert ruins, Kurast huts, Arreat farms)
// cut into pieces the game lays as landmarks (HOR-221): each floor cell that isn't the area's own ground, each shadow,
// and each wall, roof and doodad tile, drawn from the DT1s the DS1 was built with. Pieces are placed relative to the
// centre of the preset's first cell, on D2's isometric grid (a cell's centre is ((x - y) * 80, (x + y) * 40)).
// A `skip` slot whose sub index is -1 stands for all of its main index's. lvlsub.txt's sub-DS1s (puddles, tree stands,
// stones, dunes: HOR-4917) are cut the same way, a stamp per substitution group (presetStamps).
import { decodeDs1, SHADOW, type Ds1, type Ds1Cell } from '../src/d2/ds1.ts';
import { drawTile, FLOOR, type Dt1Tile } from '../src/d2/dt1.ts';
import type { Palette } from './lib.ts';

export type PresetLayer = 'floor' | 'shadow' | 'wall' | 'roof';

/** One drawn piece: palette indices over `box`, which is relative to the centre of its cell. */
export interface PresetPiece {
  layer: PresetLayer;
  /** Its cell's centre, from the centre of the preset's first cell. */
  x: number;
  y: number;
  /** What's drawn, so pieces that look the same share one sheet. */
  key: string;
  art: { box: { left: number; top: number; width: number; height: number }; frames: Uint8Array[]; fps: number };
}

export interface PresetRoom {
  /** In cells. */
  width: number;
  height: number;
  pieces: PresetPiece[];
}

const TILE_W = 160;
const TILE_H = 80;
/** A wall's blocks hang up from the bottom corner of its cell's diamond. */
const WALL_DROP = 80;
/** Orientations that mark warps and the like for the editor: never drawn. */
const SPECIAL = new Set([10, 11]);
const ROOF = 15;
/** Tiles that only mark things for D2's editor: its invisible walls, and floors drawn in its bright green. */
const MARKER_FILES = /inv_?wall/i;
const MARKER_SHARE = 0.3;

/**
 * Reads a DS1 preset and draws its pieces. `readDt1` reads a DT1 by its path under data\global\tiles; `skip` lists the
 * floor slots (main, sub) that are the area's own ground, which the game's floor already lays (their cells are left
 * out unless something lies over them).
 */
export function presetRoom(data: Uint8Array, readDt1: (file: string) => Dt1Tile[], palette: Palette, skip: [number, number][]): PresetRoom {
  const ds1 = decodeDs1(data);
  const cut = cutter(ds1, readDt1, palette, skip);
  return { width: ds1.width, height: ds1.height, pieces: cut.pieces(0, 0, ds1.width, ds1.height) };
}

/**
 * One of a sub-DS1's substitution groups (lvlsub.txt's stamps, HOR-4917) as the game lays it: its pieces from the
 * centre of its first cell, and by cell (row by row, y * width + x) what it covers. D2 lays a stamp only where every
 * cell it has a floor or a wall on is still the level's untouched ground, and its walls and non-ground floors then
 * take those cells from later stamps.
 */
export interface PresetStamp {
  width: number;
  height: number;
  pieces: PresetPiece[];
  /** The cells it has a floor or a wall on: each must be untouched ground for it to be laid. */
  covers: number[];
  /** The cells it takes from later stamps: a wall on it, or a floor that isn't the ground. */
  takes: number[];
  /**
   * The cells whose walls block walking, each with how many of its 25 subtiles they block (the DT1s' subtile flags,
   * as D2's collision has them).
   */
  blocks: { cell: number; subtiles: number }[];
}

/** A sub-DS1's substitution groups cut into stamps, each as D2 lays it (the group's own box, not its variants). */
export function presetStamps(data: Uint8Array, readDt1: (file: string) => Dt1Tile[], palette: Palette, skip: [number, number][]): PresetStamp[] {
  const ds1 = decodeDs1(data);
  const cut = cutter(ds1, readDt1, palette, skip);
  return ds1.groups.flatMap((g) => {
    const covers: number[] = [];
    const takes: number[] = [];
    const blocks: { cell: number; subtiles: number }[] = [];
    for (let y = 0; y < g.height; y++) {
      for (let x = 0; x < g.width; x++) {
        const at = cut.cell(g.x + x, g.y + y);
        if (!at) continue;
        const cell = y * g.width + x;
        if (at.floors.length || at.walls.length) covers.push(cell);
        if (at.walls.length || at.floors.some((c) => !cut.ground(c))) takes.push(cell);
        const subtiles = blockedSubtiles(at.walls.flatMap((c) => cut.wallTiles(c)));
        if (subtiles) blocks.push({ cell, subtiles });
      }
    }
    // Its shadows as one picture: a tree stand casts five shadow tiles, and the field lays dozens of stands. A shadow
    // drawn once also darkens once, as D2's does. Its floors stay tiles, which its stamps share (whole, a stamp's floor
    // is a box mostly empty round its diamond, and costs twice the memory).
    const all = cut.pieces(g.x, g.y, g.width, g.height);
    const pieces = [...all.filter((p) => p.layer === 'floor'), ...[merged(all.filter((p) => p.layer === 'shadow'))].flatMap((p) => p ?? []), ...all.filter((p) => p.layer !== 'floor' && p.layer !== 'shadow')];
    return pieces.length ? [{ width: g.width, height: g.height, pieces, covers, takes, blocks }] : [];
  });
}

/** How a DS1's cells are drawn: the tiles its DT1s hold by slot, and which floors are the area's own ground. */
function cutter(ds1: Ds1, readDt1: (file: string) => Dt1Tile[], palette: Palette, skip: [number, number][]) {
  const bySlot = new Map<string, Dt1Tile>();
  for (const file of ds1.files) {
    if (MARKER_FILES.test(file)) continue;
    for (const tile of readDt1(file)) {
      const key = `${tile.orientation}/${tile.mainIndex}/${tile.subIndex}`;
      const best = bySlot.get(key);
      // D2 picks among a slot's variants by rarity; a preset shows the commonest.
      if ((!best || tile.rarity > best.rarity) && !isMarker(tile, palette)) bySlot.set(key, tile);
    }
  }
  const tileFor = (orientation: number, c: Ds1Cell) => bySlot.get(`${orientation}/${c.main}/${c.sub}`);
  const skipped = new Set(skip.map(([main, sub]) => `${main}/${sub < 0 ? '*' : sub}`));
  const ground = (c: Ds1Cell) => skipped.has(`${c.main}/${c.sub}`) || skipped.has(`${c.main}/*`);
  // A corner's right half (3) comes with its left (4) in the same cell.
  const wallTiles = (c: Ds1Cell) => [tileFor(c.orientation, c), c.orientation === 3 ? tileFor(4, c) : undefined].filter((t): t is Dt1Tile => !!t);
  const shadowIndex = darkest(palette);
  /** What a cell holds that's drawn: its floors (all layers, ground or not), walls and shadows. */
  const cell = (cx: number, cy: number) => {
    if (cx < 0 || cy < 0 || cx >= ds1.width || cy >= ds1.height) return null;
    const i = cy * ds1.width + cx;
    return {
      floors: ds1.floors.map((layer) => layer[i]).filter((c): c is Ds1Cell => !!c && !c.hidden),
      walls: ds1.walls.flatMap((layer) => layer[i] ?? []).filter((c) => !c.hidden && !SPECIAL.has(c.orientation)),
      shadows: ds1.shadows.flatMap((layer) => layer[i] ?? []).filter((c) => !c.hidden),
    };
  };
  /** The pieces of a box of cells, placed from the centre of its first cell. */
  const pieces = (x0: number, y0: number, width: number, height: number) => {
    const out: PresetPiece[] = [];
    for (let cy = 0; cy < height; cy++) {
      for (let cx = 0; cx < width; cx++) {
        const at = cell(x0 + cx, y0 + cy)!;
        const x = (cx - cy) * 80;
        const y = (cx + cy) * 40;
        // The floor: its layers drawn one over the other, all but the ground (the area's own floor shows through).
        const floors = at.floors.filter((c) => !ground(c));
        if (floors.length) {
          const tiles = floors.flatMap((c) => tileFor(FLOOR, c) ?? []);
          const pixels = new Uint8Array(TILE_W * TILE_H);
          for (const tile of tiles) drawTile(tile, TILE_W, TILE_H).forEach((v, p) => v && (pixels[p] = v));
          const art = crop(pixels, TILE_W, -TILE_W / 2, -TILE_H / 2);
          if (art) out.push({ layer: 'floor', x, y, key: `f${tiles.map(id).join('+')}`, art });
        }
        for (const c of at.shadows) {
          const tile = tileFor(SHADOW, c);
          const art = tile && hanging(tile, WALL_DROP, shadowIndex);
          if (art) out.push({ layer: 'shadow', x, y, key: `s${id(tile)}`, art });
        }
        for (const c of at.walls) {
          for (const tile of wallTiles(c)) {
            const roof = tile.orientation === ROOF;
            const art = hanging(tile, roof ? -tile.roofHeight : WALL_DROP);
            if (art) out.push({ layer: roof ? 'roof' : 'wall', x, y, key: `w${id(tile)}`, art });
          }
        }
      }
    }
    return out;
  };
  return { cell, ground, wallTiles, pieces };
}

/** Flat pieces of one layer drawn into one, placed at the first cell's centre (later pieces over earlier). */
function merged(pieces: PresetPiece[]): PresetPiece | null {
  if (pieces.length === 0) return null;
  if (pieces.length === 1 && pieces[0].x === 0 && pieces[0].y === 0) return pieces[0];
  const left = Math.min(...pieces.map((p) => p.x + p.art.box.left));
  const top = Math.min(...pieces.map((p) => p.y + p.art.box.top));
  const width = Math.max(...pieces.map((p) => p.x + p.art.box.left + p.art.box.width)) - left;
  const height = Math.max(...pieces.map((p) => p.y + p.art.box.top + p.art.box.height)) - top;
  const pixels = new Uint8Array(width * height);
  for (const p of pieces) {
    const { box, frames } = p.art;
    const ox = p.x + box.left - left;
    const oy = p.y + box.top - top;
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const v = frames[0][y * box.width + x];
        if (v) pixels[(oy + y) * width + ox + x] = v;
      }
    }
  }
  return { layer: pieces[0].layer, x: 0, y: 0, key: pieces.map((p) => `${p.key}@${p.x},${p.y}`).join('|'), art: { box: { left, top, width, height }, frames: [pixels], fps: 0 } };
}

/** How many of a cell's 25 subtiles its tiles block walking on (DT1 subtile flag 1), the union of all of them. */
function blockedSubtiles(tiles: Dt1Tile[]) {
  let n = 0;
  for (let s = 0; s < 25; s++) if (tiles.some((t) => t.orientation !== ROOF && t.subtileFlags[s] & 1)) n++;
  return n;
}

/**
 * A wall or doodad tile (a gravestone, a tree) standing on its cell as presetRoom draws it: its picture relative to its
 * cell's centre, its feet. Null for one with nothing drawn.
 */
export const standingTile = (tile: Dt1Tile) => hanging(tile, WALL_DROP);

const id = (t: Dt1Tile) => `${t.orientation}.${t.mainIndex}.${t.subIndex}.${t.rarity}.${t.blocks.length}`;

/** A wall, roof or shadow tile drawn `drop` pixels below its cell's top corner (its blocks reach up from there), cropped. */
function hanging(tile: Dt1Tile, drop: number, fill?: number) {
  let top = Infinity;
  let bottom = -Infinity;
  for (const b of tile.blocks) {
    top = Math.min(top, b.y + drop);
    bottom = Math.max(bottom, b.y + drop + 32);
  }
  if (!Number.isFinite(top)) return null;
  const height = bottom - top;
  const pixels = drawTile(tile, TILE_W, height, top - drop);
  if (fill !== undefined) pixels.forEach((v, p) => v && (pixels[p] = fill));
  return crop(pixels, TILE_W, -TILE_W / 2, top - TILE_H / 2);
}

/** Crops an image (whose top-left is at `left`, `top` from its cell's centre) to what's drawn. */
function crop(pixels: Uint8Array, width: number, left: number, top: number) {
  const height = pixels.length / width;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < pixels.length; p++) {
    if (!pixels[p]) continue;
    const x = p % width;
    const y = (p - x) / width;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) out.set(pixels.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w), y * w);
  return { box: { left: left + x0, top: top + y0, width: w, height: h }, frames: [out], fps: 0 };
}

/** The palette's darkest colour (index 0 is see-through): D2 darkens the floor under a shadow tile. */
function darkest(palette: Palette) {
  let best = 1;
  for (let i = 1; i < 256; i++) if (palette[i][0] + palette[i][1] + palette[i][2] < palette[best][0] + palette[best][1] + palette[best][2]) best = i;
  return best;
}

/** A tile drawn mostly in the editor's bright green: a marker D2 never shows. */
function isMarker(tile: Dt1Tile, palette: Palette) {
  let green = 0;
  let all = 0;
  for (const block of tile.blocks) {
    for (const v of block.data) {
      const [r, g, b] = palette[v];
      all++;
      if (g > 120 && g > r * 1.8 && g > b * 1.8) green++;
    }
  }
  return all > 0 && green / all > MARKER_SHARE;
}
