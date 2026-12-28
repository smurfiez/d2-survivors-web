// Pixel readback a browser may tamper with (HOR-408: a hero drawn invisible, on Brave).
// Fingerprinting protections change what a page reads back from a canvas: Brave's Shields flip the low bit of a few
// hundred pixels' colours on every getImageData, toDataURL and readPixels ("farbling"), and stricter blockers return
// noise or blanks. The game draws on the GPU and never needs to read a frame back, but three things did read pixels:
//
// - Pixi's canvas renderer, the one a browser without working WebGL gets (hardware acceleration off, a blocklisted
//   GPU), asks a 1-pixel canvas whether 'multiply' compositing works and believes what it reads. Farbled, the answer is
//   no, so every 'multiply' sprite draws as a plain one: the light map, which multiplies the whole world, then covers
//   it opaque grey, hero and monsters with it. Tints fall back to a per-pixel readback too. display.ts's
//   fixCanvasRenderer asks the context itself instead (compositeSupported): an operation it can't do doesn't stick.
// - The HUD's bitmap fonts were cut from their atlas through a canvas (ui.ts); read back as noise, every word is a box
//   of static. Where readback isn't exact, the atlas is decoded from its PNG in JS instead (png.ts).
// - The title's subtitle shades its letters on a canvas (frontend/subtitle.ts): it skips that work where what it reads
//   back is garbled.
//
// canvasReadback() finds out once, the way a page can: draw a known pattern, read it back, compare.

/** The probe's side, in pixels: 64 pixels, so a farbler that touches a few hundred of a canvas's always shows. */
const PROBE = 8;

/** The pattern the probe draws: opaque pixels (stored exactly, premultiplied or not) of distinct, scattered colours. */
export function probePattern(size = PROBE): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(new ArrayBuffer(size * size * 4));
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = (i * 37 + 11) & 255;
    data[i * 4 + 1] = (i * 91 + 53) & 255;
    data[i * 4 + 2] = (i * 151 + 97) & 255;
    data[i * 4 + 3] = 255;
  }
  return data;
}

/** Whether `read` is exactly `drawn`. */
export function samePixels(drawn: ArrayLike<number>, read: ArrayLike<number> | null | undefined) {
  if (!read || read.length !== drawn.length) return false;
  for (let i = 0; i < drawn.length; i++) if (drawn[i] !== read[i]) return false;
  return true;
}

/**
 * What a canvas reads back: 'exact', what was drawn; 'farbled', colours off by one here and there with alpha intact
 * (Brave's standard Shields), harmless to work that thresholds or shades; 'garbled', anything else (noise, blanks).
 */
export type Readback = 'exact' | 'farbled' | 'garbled';

/** How `read` compares with `drawn` (both RGBA). */
export function classifyReadback(drawn: ArrayLike<number>, read: ArrayLike<number> | null | undefined): Readback {
  if (samePixels(drawn, read)) return 'exact';
  if (!read || read.length !== drawn.length) return 'garbled';
  for (let i = 0; i < drawn.length; i++) {
    const off = Math.abs(drawn[i] - read[i]);
    if ((i & 3) === 3 ? off !== 0 : off > 1) return 'garbled';
  }
  return 'farbled';
}

let found: Readback | null = null;

/** How this page's 2D canvases read back what was drawn on them. Found out once. */
export function canvasReadback(): Readback {
  if (found) return found;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PROBE;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const pattern = probePattern();
    g.putImageData(new ImageData(pattern, PROBE, PROBE), 0, 0);
    found = classifyReadback(pattern, g.getImageData(0, 0, PROBE, PROBE).data);
  } catch {
    found = 'garbled';
  }
  return found;
}

/**
 * Pixi's canvas blend modes that need the browser's "new" composite operations, each with the operation it is when
 * the browser has it (Pixi's mapCanvasBlendModesToPixi with its probe's answer yes).
 */
export const ADVANCED_BLENDS: Record<string, GlobalCompositeOperation> = {
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color-dodge': 'color-dodge',
  'color-burn': 'color-burn',
  'hard-light': 'hard-light',
  'soft-light': 'soft-light',
  difference: 'difference',
  exclusion: 'exclusion',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
  'linear-burn': 'color-burn',
  'linear-dodge': 'color-dodge',
  'linear-light': 'hard-light',
  'pin-light': 'hard-light',
  'vivid-light': 'hard-light',
  negation: 'difference',
  'screen-npm': 'screen',
};

/**
 * Points `map` (blend mode → composite operation) at the operations `supported` says the browser has, where Pixi left
 * the plain 'source-over' in their place. The blend modes it changed.
 */
export function restoreBlends(map: Record<string, string>, supported: (op: GlobalCompositeOperation) => boolean): string[] {
  const changed: string[] = [];
  for (const [mode, op] of Object.entries(ADVANCED_BLENDS)) {
    if (map[mode] === op || !supported(op)) continue;
    map[mode] = op;
    changed.push(mode);
  }
  return changed;
}

/** Whether the 2D context does `op`: an operation it doesn't know is ignored when set, so the old one stays. */
export function compositeSupported(g: { globalCompositeOperation: string }, op: GlobalCompositeOperation) {
  g.globalCompositeOperation = 'source-over';
  g.globalCompositeOperation = op;
  return g.globalCompositeOperation === op;
}
