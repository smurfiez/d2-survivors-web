// COF files say which layers an animation has and in what order to draw them each frame.

/** Layer component codes, in COF index order. */
export const COMPONENTS = ['HD', 'TR', 'LG', 'RA', 'LA', 'RH', 'LH', 'SH', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];

export interface Cof {
  /** `shadow`: whether D2 draws the layer into the unit's shadow (glows and blood pools don't). */
  layers: { component: string; weaponClass: string; shadow: boolean }[];
  framesPerDirection: number;
  directions: number;
  /**
   * Draw order per [COF direction][frame], as component codes. A COF's directions run clockwise from facing the camera,
   * not in its DCCs' order: cofDirection() says which holds a DCC direction's.
   */
  order: string[][][];
}

const HEADER_SIZE = 28;
const LAYER_SIZE = 9;

export function parseCof(data: Uint8Array): Cof {
  const layerCount = data[0];
  const framesPerDirection = data[1];
  const directions = data[2];
  let p = HEADER_SIZE;
  const layers: Cof['layers'] = [];
  for (let i = 0; i < layerCount; i++) {
    const weaponClass = String.fromCharCode(...data.subarray(p + 5, p + 8)).replace(/\0.*$/, '');
    layers.push({ component: COMPONENTS[data[p]], weaponClass, shadow: data[p + 1] !== 0 });
    p += LAYER_SIZE;
  }
  p += framesPerDirection; // per-frame events (attack hit frames etc.)
  const order: string[][][] = [];
  for (let d = 0; d < directions; d++) {
    const frames: string[][] = [];
    for (let f = 0; f < framesPerDirection; f++) {
      frames.push(Array.from(data.subarray(p, p + layerCount), (c) => COMPONENTS[c]));
      p += layerCount;
    }
    order.push(frames);
  }
  if (p !== data.length) throw new Error(`Unexpected COF size: parsed ${p} of ${data.length} bytes`);
  return { layers, framesPerDirection, directions, order };
}

/**
 * D2's DCC direction indices clockwise on screen from facing the camera, for 8, 16, 32 or 64 directions: 0 SW, 1 NW,
 * 2 NE, 3 SE, 4 S, 5 W, 6 N, 7 E, then each finer set's in between.
 */
export function clockwise(directions: number): number[] {
  if (directions <= 8) return [4, 0, 5, 1, 6, 2, 7, 3];
  const half = clockwise(directions / 2);
  return half.flatMap((d, i) => [d, directions / 2 + i]);
}

/**
 * Where a DCC direction's draw order sits in its COF (HOR-818, HOR-959). A COF lists its layer priorities clockwise
 * from facing the camera (0 S, 1 SSW, 2 SW... on 16), not in its DCCs' order (0 SW, 1 NW... above): D2 turns the
 * unit's 64-way facing into each by its own table (OpenDiablo2 d2cof Dir64ToCof against d2dcc Dir64ToDcc). Read in the
 * DCCs' order, a Barbarian running east stacked his layers as if he faced west, his shield over his chest and his axe
 * behind him; a monster's, as the extraction composited them, likewise.
 */
export function cofDirection(dccDirection: number, directions: number) {
  return directions === 8 || directions === 16 || directions === 32 || directions === 64 ? clockwise(directions).indexOf(dccDirection) : dccDirection;
}
