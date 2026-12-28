// Renders the D2R Warlock's body as classic D2 sprite sheets from the player's own D2R install (HOR-4429): his HD
// model posed through eight of its clips, drawn from D2's 16 directions at four times the size, downscaled, and
// quantized to the Act I palette. Synchronous and free of Node and native modules, so the extraction's worker (or a
// Web Worker) can run it; tools/warlock/render/cli.ts runs it from the command line.
import { clockwise } from '../../../src/d2/cof.ts';
import { animate, loadWarlock } from './model.ts';
import { rasterize } from './raster.ts';
import { resizeRgba } from './resample.ts';

export type BodyMode = 'NU' | 'RN' | 'SC' | 'A1' | 'DT' | 'GH' | 'KK' | 'BL';

export interface BodySheet {
  mode: BodyMode;
  directions: 16;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  /** The foot anchor within a frame. */
  originX: number;
  originY: number;
  /** frameWidth * framesPerDirection wide, frameHeight * 16 high: one row per direction in D2's DCC order. */
  rgba: Uint8Array;
}

interface ModeSpec {
  mode: BodyMode;
  /** The prototype's name for the sheet (neutral.png...), which the local preview reads. */
  name: string;
  clip: string;
  frames: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
}

/**
 * The sheets, their clips and frame counts. Frame size and foot anchor are fixed across a mode's 16 directions; the
 * levitated attack sweeps a wider arc than the stand, run and cast, and the death, hit, kick and block reach further
 * than those.
 */
export const BODY_MODES: readonly ModeSpec[] = [
  { mode: 'NU', name: 'neutral', clip: '1hs_neutral', frames: 25, width: 156, height: 144, originX: 78, originY: 108 },
  { mode: 'RN', name: 'run', clip: '1hs_run', frames: 13, width: 156, height: 144, originX: 78, originY: 108 },
  { mode: 'SC', name: 'cast', clip: '1hs_cast', frames: 16, width: 156, height: 144, originX: 78, originY: 108 },
  { mode: 'A1', name: 'attack1', clip: '1hs_attack1', frames: 15, width: 264, height: 212, originX: 132, originY: 144 },
  { mode: 'DT', name: 'death', clip: 'hth_death', frames: 22, width: 220, height: 184, originX: 110, originY: 120 },
  { mode: 'GH', name: 'gethit', clip: '1hs_gethit', frames: 8, width: 220, height: 184, originX: 110, originY: 120 },
  { mode: 'KK', name: 'kick', clip: '1hs_kick', frames: 12, width: 220, height: 184, originX: 110, originY: 120 },
  { mode: 'BL', name: 'block', clip: '1hs_block', frames: 8, width: 220, height: 184, originX: 110, originY: 120 },
];

/** Drawn at this many times the sheet's size, then downscaled: the model's detail averages into D2-sized pixels. */
export const SUPERSAMPLE = 4;
/** Sheet pixels per model unit: the HD hero's height on screen matches the classic classes'. */
export const SCALE = 10.35;
/** Below this alpha a downscaled pixel is left clear: D2's sprites have no partial transparency. */
const ALPHA_CUT = 90;

/**
 * The palette lookup: every 15-bit colour (5 bits a channel, sampled at the middle of its step) to its nearest palette
 * index by a weighted distance that favours green, then red (index 0, the transparent one, never matches).
 */
export function paletteLookup(palette: number[][]): Uint8Array {
  const lut = new Uint8Array(32 ** 3);
  for (let i = 0; i < lut.length; i++) {
    const r = (i >> 10) * 8 + 4;
    const g = ((i >> 5) & 31) * 8 + 4;
    const b = (i & 31) * 8 + 4;
    let best = Infinity;
    for (let j = 1; j < 256; j++) {
      const [pr, pg, pb] = palette[j];
      const d = 3 * (pr - r) ** 2 + 4 * (pg - g) ** 2 + 2 * (pb - b) ** 2;
      if (d < best) {
        best = d;
        lut[i] = j;
      }
    }
  }
  return lut;
}

/**
 * Snaps a downscaled frame to the palette in place. Colour is first brightened, given contrast and a little more
 * saturation: the HD albedos are darker and flatter than D2's hand-painted art.
 */
export function quantize(rgba: Uint8Array, palette: number[][], lut: Uint8Array) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < ALPHA_CUT) {
      rgba.fill(0, i, i + 4);
      continue;
    }
    const avg = (rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3;
    const ch = (n: number) => Math.min(255, Math.max(0, n * 1.17 + (n - avg) * 0.22 - 16)) >> 3;
    const [r, g, b] = palette[lut[(ch(rgba[i]) << 10) + (ch(rgba[i + 1]) << 5) + ch(rgba[i + 2])]];
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = 255;
  }
}

/**
 * The Warlock's eight body sheets. `read` gives a file of the D2R install by its CASC name (data:data/hd/...), or null;
 * a missing file throws an Error naming it. `palette` is the Act I palette as 256 RGBA (tools/lib.ts Palette).
 * `progress` hears after each drawn frame, out of every frame of every direction of every mode.
 */
export function renderWarlockBody(
  read: (path: string) => Uint8Array | null,
  palette: number[][],
  progress?: (done: number, total: number) => void,
): BodySheet[] {
  if (palette.length !== 256) throw new Error(`The Warlock's sheets need a 256-colour palette, not ${palette.length}`);
  // D2 has no one-handed death, so DT plays the hand-to-hand one.
  const model = loadWarlock(read, BODY_MODES.map((m) => m.clip));
  const lut = paletteLookup(palette);
  // Row of each drawn direction: drawing turns clockwise from facing the camera; D2 orders a sheet's rows by its DCCs'.
  const rows = clockwise(16);
  const total = BODY_MODES.reduce((sum, m) => sum + m.frames * 16, 0);
  let done = 0;
  return BODY_MODES.map((spec) => {
    const { frames: n, width: W, height: H } = spec;
    const rgba = new Uint8Array(W * n * H * 16 * 4);
    const scratch = { pixels: new Uint8Array(W * H * SUPERSAMPLE ** 2 * 4), depth: new Float32Array(W * H * SUPERSAMPLE ** 2) };
    for (let f = 0; f < n; f++) {
      animate(model, spec.clip, f / n);
      for (let d = 0; d < 16; d++) {
        const big = rasterize(model, {
          angle: (-d * Math.PI) / 8,
          scale: SCALE * SUPERSAMPLE,
          width: W * SUPERSAMPLE,
          height: H * SUPERSAMPLE,
          originX: spec.originX * SUPERSAMPLE,
          originY: spec.originY * SUPERSAMPLE,
        }, scratch);
        const frame = resizeRgba(big, W * SUPERSAMPLE, H * SUPERSAMPLE, W, H, true);
        quantize(frame, palette, lut);
        if (!frame.some((v, i) => (i & 3) === 3 && v > 0)) throw new Error(`The Warlock's ${spec.mode} frame ${f}, direction ${d} is empty`);
        for (let y = 0; y < H; y++)
          rgba.set(frame.subarray(y * W * 4, (y + 1) * W * 4), ((rows[d] * H + y) * W * n + f * W) * 4);
        progress?.(++done, total);
      }
    }
    return {
      mode: spec.mode,
      directions: 16,
      framesPerDirection: n,
      frameWidth: W,
      frameHeight: H,
      originX: spec.originX,
      originY: spec.originY,
      rgba,
    };
  });
}
