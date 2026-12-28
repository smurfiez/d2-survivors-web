// The Frost Grump's portrait (HOR-9101, docs/design/2026-12-04-christmas-merc.md §7): D2 has none for him, so it's made
// on the player's machine from his own look, the Frozen Horror's first idle frame, his head and shoulders
// cut out, tinted his green and framed as D2's 46×41 hireling portraits are. Nothing of Blizzard's in the repo: the
// pixels are the player's files'. hirelingArt.ts loadHirelings puts it in his row of the table as a data URL, so every
// place that shows a hireling's portrait (the corner, his panel, a leaderboard run's) shows his.
import type { PackedSheet } from '../catalog.ts';
import { d2Url } from '../d2url.ts';

/** D2's hireling portrait: 46×41 with a one-pixel frame. */
const WIDTH = 46;
const HEIGHT = 41;
/** The frame's colour, as the plain square's (style.css .merc-face.plain), and the dark behind him. */
const FRAME = '#5a4a32';
const BACK = '#0c0a08';
/**
 * South-east in D2's eight-direction order (sprites.ts d2Direction): three-quarters to the camera, his head and claws
 * clear of the spikes on his back, as D2's hireling portraits turn. Facing the camera they hide his head.
 */
const FACING = 3;
/** How much of his height from the top the portrait takes: his hunched head, shoulders and claws. */
const HEAD_SHARE = 0.65;

/** His portrait as a data URL from `look`'s idle sheet, tinted `tint`; null without the sheet or a canvas. */
export async function grumpPortrait(look: string, tint: number): Promise<string | null> {
  try {
    const response = await fetch(d2Url(`sprites/monsters/${look}.json`));
    if (!response.ok) return null;
    const sheet = ((await response.json()) as Partial<Record<string, PackedSheet>>).NU;
    if (!sheet) return null;
    const direction = sheet.directions > FACING ? FACING : 0;
    const at = direction * sheet.framesPerDirection * 7;
    const [page, x, y, w, h, dx, dy] = sheet.frames.slice(at, at + 7);
    const image = await loadImage(d2Url(sheet.pages[page]));
    // The frame in its cell, then what of it isn't empty.
    const cell = canvas(sheet.frameWidth, sheet.frameHeight);
    const pen = cell.getContext('2d', { willReadFrequently: true });
    if (!pen) return null;
    pen.drawImage(image, x, y, w, h, dx, dy, w, h);
    const crop = headBox(pen.getImageData(0, 0, cell.width, cell.height));
    if (!crop) return null;
    // Tinted: his pixels multiplied by his green, then cut back to his shape.
    const tinted = canvas(crop.w, crop.h);
    const ink = tinted.getContext('2d');
    if (!ink) return null;
    ink.drawImage(cell, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    ink.globalCompositeOperation = 'multiply';
    ink.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
    ink.fillRect(0, 0, crop.w, crop.h);
    ink.globalCompositeOperation = 'destination-in';
    ink.drawImage(cell, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    const out = canvas(WIDTH, HEIGHT);
    const face = out.getContext('2d');
    if (!face) return null;
    face.fillStyle = FRAME;
    face.fillRect(0, 0, WIDTH, HEIGHT);
    face.fillStyle = BACK;
    face.fillRect(1, 1, WIDTH - 2, HEIGHT - 2);
    face.drawImage(tinted, 0, 0, crop.w, crop.h, 1, 1, WIDTH - 2, HEIGHT - 2);
    return out.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Where his head and shoulders are in a frame's pixels: the top HEAD_SHARE of what isn't empty, as wide as the portrait's
 * shape asks, centred on his pixels there. Null for an empty frame.
 */
export function headBox({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): { x: number; y: number; w: number; h: number } | null {
  let top = height;
  let bottom = -1;
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++)
      if (data[(row * width + col) * 4 + 3] > 0) {
        top = Math.min(top, row);
        bottom = Math.max(bottom, row);
      }
  if (bottom < 0) return null;
  const h = Math.max(4, Math.round((bottom - top + 1) * HEAD_SHARE));
  const w = Math.round((h * (WIDTH - 2)) / (HEIGHT - 2));
  let sum = 0;
  let count = 0;
  for (let row = top; row < Math.min(height, top + h); row++)
    for (let col = 0; col < width; col++)
      if (data[(row * width + col) * 4 + 3] > 0) {
        sum += col;
        count++;
      }
  const centre = count ? sum / count : width / 2;
  return { x: Math.round(centre - w / 2), y: top, w, h };
}

function canvas(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}
