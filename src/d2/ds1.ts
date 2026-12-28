// Decoder for DS1, D2's map presets: the hand-built rooms (lvlprest.txt) that levels are laid out from, a grid of
// cells each naming floor, wall and shadow tiles of the DT1 libraries by orientation, main and sub index.
// Follows the format as documented by Paul Siramy and implemented in OpenDiablo2.

/** One layer's tile in a cell: the DT1 slot it names (main and sub index), or none. */
export interface Ds1Cell {
  main: number;
  sub: number;
  /** The DT1 orientation: FLOOR (0) for floors, a wall piece for walls (from the orientation layer), 13 for shadows. */
  orientation: number;
  /** Flagged hidden in the editor (D2 doesn't draw it). */
  hidden: boolean;
}

export interface Ds1Object {
  /** 1: a monster, 2: an object (by D2's internal per-act table). */
  type: number;
  id: number;
  /** In subtiles (five to a tile). */
  x: number;
  y: number;
}

/**
 * A substitution group of a sub-DS1 (lvlsub.txt's stamps: a puddle, a stand of trees, a dune): a box of the file's cells
 * D2 lays whole onto a level's plain floor, and how many variants of it the file holds beside it, each one box over
 * past a cell's gap (D2 lays those only for lvlsub rows that check every spot, CheckAll).
 */
export interface Ds1Group {
  /** In cells. */
  x: number;
  y: number;
  width: number;
  height: number;
  variants: number;
}

export interface Ds1 {
  version: number;
  /** In tiles. */
  width: number;
  height: number;
  /** The DT1 libraries the preset was built from, as data\global\tiles paths ("act1/town/floor.dt1"). */
  files: string[];
  /** Per layer, row by row (y * width + x); null where the layer has nothing. */
  floors: (Ds1Cell | null)[][];
  walls: (Ds1Cell | null)[][];
  shadows: (Ds1Cell | null)[][];
  objects: Ds1Object[];
  /** A sub-DS1's substitution groups (version 12 and up, saved with a substitution method); none for a preset room. */
  groups: Ds1Group[];
}

/** Version < 7 stored wall orientations in an older numbering. */
const OLD_ORIENTATION = [0x00, 0x01, 0x02, 0x01, 0x02, 0x03, 0x03, 0x05, 0x05, 0x06, 0x06, 0x07, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x14];

export const SHADOW = 13;

export function decodeDs1(data: Uint8Array): Ds1 {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let p = 0;
  const int = () => {
    const v = view.getInt32(p, true);
    p += 4;
    return v;
  };
  const version = int();
  const width = int() + 1;
  const height = int() + 1;
  if (version < 1 || version > 20 || width < 1 || height < 1 || width > 1024 || height > 1024) throw new Error('Not a DS1 file');
  if (version >= 8) int(); // act
  // How a sub-DS1 is substituted (1 fixed, 2 random); 0 for a preset room. Such a file saves a layer of group tags.
  const tagType = version >= 10 ? int() : 0;
  const files: string[] = [];
  if (version >= 3) {
    const count = int();
    for (let i = 0; i < count; i++) {
      let end = p;
      while (end < data.length && data[end] !== 0) end++;
      const name = new TextDecoder('latin1').decode(data.subarray(p, end));
      p = end + 1;
      // "\d2\data\global\tiles\act1\town\floor.tg1": the editor's names for the DT1s.
      files.push(
        name
          .toLowerCase()
          .replace(/\\/g, '/')
          .replace(/^.*?data\/global\/tiles\//, '')
          .replace(/\.tg1$/, '.dt1'),
      );
    }
  }
  if (version >= 9 && version <= 13) p += 8;
  let wallLayers = 1;
  let floorLayers = 1;
  if (version >= 4) {
    wallLayers = int();
    floorLayers = version >= 16 ? int() : 1;
  }
  const cells = width * height;
  const layer = () => {
    const out: number[] = new Array(cells);
    for (let i = 0; i < cells; i++) out[i] = view.getUint32(p + i * 4, true);
    p += cells * 4;
    return out;
  };
  // Older files: wall, floor, orientation, tag, shadow; newer: each wall layer with its orientations, the floors,
  // the shadow, then the tags if any.
  const wallData: number[][] = [];
  const orientData: number[][] = [];
  const floorData: number[][] = [];
  let shadowData: number[] = [];
  if (version < 4) {
    wallData.push(layer());
    floorData.push(layer());
    orientData.push(layer());
    layer(); // tags
    shadowData = layer();
  } else {
    for (let i = 0; i < wallLayers; i++) {
      wallData.push(layer());
      orientData.push(layer());
    }
    for (let i = 0; i < floorLayers; i++) floorData.push(layer());
    shadowData = layer();
    if (tagType === 1 || tagType === 2) layer();
  }
  const cell = (dw: number, orientation: number): Ds1Cell | null => {
    if ((dw & 0xff) === 0) return null;
    return { main: (dw >>> 20) & 0x3f, sub: (dw >>> 8) & 0x3f, orientation, hidden: dw >>> 31 === 1 };
  };
  const floors = floorData.map((l) => l.map((dw) => cell(dw, 0)));
  const walls = wallData.map((l, i) =>
    l.map((dw, c) => {
      let orientation = orientData[i][c] & 0xff;
      if (version < 7) orientation = OLD_ORIENTATION[orientation] ?? orientation;
      return cell(dw, orientation);
    }),
  );
  const shadows = [shadowData.map((dw) => cell(dw, SHADOW))];
  const objects: Ds1Object[] = [];
  if (version >= 2 && p + 4 <= data.length) {
    const count = int();
    for (let i = 0; i < count && p + 16 <= data.length; i++) {
      const type = int();
      const id = int();
      const x = int();
      const y = int();
      if (version > 5) int(); // flags
      objects.push({ type, id, x, y });
    }
  }
  const groups: Ds1Group[] = [];
  if (version >= 12 && (tagType === 1 || tagType === 2) && p + 4 <= data.length) {
    if (version >= 18) int();
    const count = int();
    for (let i = 0; i < count && p + 16 <= data.length; i++) {
      const x = int();
      const y = int();
      const w = int();
      const h = int();
      groups.push({ x, y, width: w, height: h, variants: version >= 13 ? int() : 0 });
    }
  }
  return { version, width, height, files, floors, walls, shadows, objects, groups };
}
