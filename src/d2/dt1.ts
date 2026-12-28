// Decoder for DT1, D2's tile libraries: the floors, walls, roofs and shadows that levels are built from.
// Follows the format as documented by Paul Siramy and implemented in OpenDiablo2.

/** The orientation of floor tiles; walls, roofs and shadows use the others. */
export const FLOOR = 0;

export interface Dt1Block {
  /** Pixel position inside the tile: 0..128 × 0..64 for floors, negative y for walls rising above the floor. */
  x: number;
  y: number;
  gridX: number;
  gridY: number;
  /** 1: a 32×15 isometric diamond of raw pixels; anything else: 32-wide RLE. */
  format: number;
  data: Uint8Array;
}

export interface Dt1Tile {
  direction: number;
  roofHeight: number;
  /** Material bits for footsteps and the like: 0x2 water, 0x20 dirt, 0x40 sand, 0x100 lava, 0x400 snow, ... */
  material: number;
  /** As stored: negative, measured upwards from the floor line. */
  height: number;
  width: number;
  /** The orientation DS1 maps use to place it: FLOOR, a wall piece, a roof, a shadow. */
  orientation: number;
  /** Main and sub index name the slot a DS1 cell asks for; tiles sharing a slot are random variants. */
  mainIndex: number;
  subIndex: number;
  /** Weight among the slot's variants (0 = never picked at random), or the frame number of an animated tile. */
  rarity: number;
  /** Per-subtile flags, 5×5: 0x1 blocks walking, 0x2 line of sight, 0x4 jumping, ... */
  subtileFlags: Uint8Array;
  blocks: Dt1Block[];
}

const HEADER_SIZE = 276;
const TILE_SIZE = 96;
const BLOCK_SIZE = 20;
const ISO_FORMAT = 1;

// An isometric block is 15 rows of a 32-wide diamond, 256 pixels in all.
const ISO_ROW_X = [14, 12, 10, 8, 6, 4, 2, 0, 2, 4, 6, 8, 10, 12, 14];
const ISO_ROW_WIDTH = [4, 8, 12, 16, 20, 24, 28, 32, 28, 24, 20, 16, 12, 8, 4];

export function decodeDt1(data: Uint8Array): Dt1Tile[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getInt32(0, true) !== 7 || view.getInt32(4, true) !== 6) throw new Error('Not a DT1 file');
  const tileCount = view.getInt32(268, true);
  const tilesAt = view.getInt32(272, true) || HEADER_SIZE;
  const tiles: Dt1Tile[] = [];
  for (let t = 0; t < tileCount; t++) {
    const p = tilesAt + t * TILE_SIZE;
    const blocksAt = view.getInt32(p + 72, true);
    const blockCount = view.getInt32(p + 80, true);
    const blocks: Dt1Block[] = [];
    for (let b = 0; b < blockCount; b++) {
      const q = blocksAt + b * BLOCK_SIZE;
      const length = view.getInt32(q + 10, true);
      const offset = view.getInt32(q + 16, true);
      blocks.push({
        x: view.getInt16(q, true),
        y: view.getInt16(q + 2, true),
        gridX: data[q + 6],
        gridY: data[q + 7],
        format: view.getInt16(q + 8, true),
        data: data.subarray(blocksAt + offset, blocksAt + offset + length),
      });
    }
    tiles.push({
      direction: view.getInt32(p, true),
      roofHeight: view.getInt16(p + 4, true),
      material: view.getUint16(p + 6, true),
      height: view.getInt32(p + 8, true),
      width: view.getInt32(p + 12, true),
      orientation: view.getInt32(p + 20, true),
      mainIndex: view.getInt32(p + 24, true),
      subIndex: view.getInt32(p + 28, true),
      rarity: view.getInt32(p + 32, true),
      subtileFlags: data.slice(p + 40, p + 65),
      blocks,
    });
  }
  return tiles;
}

/** Paints a tile's blocks as palette indices (0 = transparent) into a width × height image, shifted down by `top`. */
export function drawTile(tile: Dt1Tile, width: number, height: number, top = 0): Uint8Array {
  const pixels = new Uint8Array(width * height);
  const put = (x: number, y: number, index: number) => {
    if (x >= 0 && x < width && y >= 0 && y < height) pixels[x + y * width] = index;
  };
  for (const block of tile.blocks) {
    const ox = block.x;
    const oy = block.y - top;
    const { data } = block;
    if (block.format === ISO_FORMAT) {
      let p = 0;
      for (let y = 0; y < ISO_ROW_X.length; y++) {
        for (let i = 0; i < ISO_ROW_WIDTH[y]; i++) put(ox + ISO_ROW_X[y] + i, oy + y, data[p++]);
      }
    } else {
      // RLE: (skip, count) pairs, then `count` raw pixels; (0, 0) ends the row.
      let p = 0;
      let x = 0;
      let y = 0;
      while (p + 1 < data.length) {
        const skip = data[p++];
        const count = data[p++];
        if (skip === 0 && count === 0) {
          x = 0;
          y++;
          continue;
        }
        x += skip;
        for (let i = 0; i < count; i++) put(ox + x++, oy + y, data[p++]);
      }
    }
  }
  return pixels;
}
