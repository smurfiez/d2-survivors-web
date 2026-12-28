// The D2R Warlock at the Rogue Encampment's campfire (HOR-4429): LoD's hero select (src/game/frontend/heroSelect.ts)
// plays each hero's NU1 (idling in the dark), NU2 (the same, lit, under the mouse), FW (walking into the light), NU3
// (standing picked) and BW (walking back). D2R's own campfire clips of his HD model play those parts; they are drawn here
// from one side, as the classic heroes' DC6s are, into the Act I palette, a frame strip each. Synchronous and free of
// Node and native modules, as the body (index.ts), so the extraction's workers draw it too.
import { animate, loadWarlock } from './model.ts';
import { rasterize } from './raster.ts';
import { resizeRgba } from './resample.ts';
import { paletteLookup, quantize } from './index.ts';

export type CampfireMode = 'idle' | 'hover' | 'forward' | 'selected' | 'back';

/** A mode's strip: `frames` cells of `width` × `height` side by side, the feet at (originX, originY) in each. */
export interface CampfireSheet {
  mode: CampfireMode;
  frames: number;
  fps: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  rgba: Uint8Array;
}

/** D2R's clips for each part, and how much of the light the frame keeps (the dark ring of heroes against the lit one). */
const CLIPS: readonly { mode: CampfireMode; clip: string; light: number }[] = [
  { mode: 'idle', clip: 'hth_fe_neutral_unselected', light: 0.27 },
  { mode: 'hover', clip: 'hth_fe_neutral_unselected', light: 1 },
  { mode: 'forward', clip: 'hth_fe_neutral_to_selected', light: 1 },
  { mode: 'selected', clip: 'hth_fe_neutral_selected', light: 1 },
  { mode: 'back', clip: 'hth_fe_selected_to_neutral', light: 1 },
];

/** Frames a second: the classic heroes' run from 6.4 to 20.7. */
export const CAMPFIRE_FPS = 12;
/** Sheet pixels per model unit: about the classic heroes' 180 pixels tall, a little more as he stands nearer. */
const SCALE = 29;
/** Turned toward the fire, which burns to his left from where he stands. */
const ANGLE = (35 * Math.PI) / 180;
/** The campfire's camera looks at the heroes nearly level, not down at D2's 30 degrees. */
const PITCH = (12 * Math.PI) / 180;
const SUPERSAMPLE = 3;
/** The drawing room around his feet before each strip is cropped to what he fills. */
const ROOM = { width: 360, height: 400, originX: 180, originY: 330 };

/** His five campfire strips, each cropped to the box his clip fills; `read` and `palette` as renderWarlockBody's. */
export function renderWarlockCampfire(read: (path: string) => Uint8Array | null, palette: number[][]): CampfireSheet[] {
  if (palette.length !== 256) throw new Error(`The Warlock's campfire needs a 256-colour palette, not ${palette.length}`);
  const model = loadWarlock(read, [...new Set(CLIPS.map((c) => c.clip))]);
  const lut = paletteLookup(palette);
  const { width: W, height: H, originX, originY } = ROOM;
  const scratch = { pixels: new Uint8Array(W * H * SUPERSAMPLE ** 2 * 4), depth: new Float32Array(W * H * SUPERSAMPLE ** 2) };
  return CLIPS.map(({ mode, clip, light }) => {
    const n = Math.max(1, Math.round(model.clips.get(clip)!.duration * CAMPFIRE_FPS));
    const frames: Uint8Array[] = [];
    for (let f = 0; f < n; f++) {
      animate(model, clip, f / n);
      const big = rasterize(model, {
        angle: ANGLE,
        pitch: PITCH,
        scale: SCALE * SUPERSAMPLE,
        width: W * SUPERSAMPLE,
        height: H * SUPERSAMPLE,
        originX: originX * SUPERSAMPLE,
        originY: originY * SUPERSAMPLE,
      }, scratch);
      const frame = resizeRgba(big, W * SUPERSAMPLE, H * SUPERSAMPLE, W, H, true);
      if (light < 1) for (let i = 0; i < frame.length; i += 4) for (let c = 0; c < 3; c++) frame[i + c] = Math.round(frame[i + c] * light);
      quantize(frame, palette, lut);
      frames.push(frame);
    }
    // The box every frame of the clip fills, so the strip carries no empty room.
    let [left, top, right, bottom] = [W, H, -1, -1];
    for (const frame of frames)
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          if (frame[(y * W + x) * 4 + 3]) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
    if (right < 0) throw new Error(`The Warlock's campfire ${mode} is empty`);
    const width = right - left + 1;
    const height = bottom - top + 1;
    if (left === 0 || top === 0 || right === W - 1 || bottom === H - 1) throw new Error(`The Warlock's campfire ${mode} reaches its room's edge`);
    const rgba = new Uint8Array(width * n * height * 4);
    frames.forEach((frame, f) => {
      for (let y = 0; y < height; y++) rgba.set(frame.subarray(((top + y) * W + left) * 4, ((top + y) * W + left + width) * 4), (y * width * n + f * width) * 4);
    });
    return { mode, frames: n, fps: CAMPFIRE_FPS, width, height, originX: originX - left, originY: originY - top, rgba };
  });
}
