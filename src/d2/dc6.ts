// Decoder for DC6, D2's run-length encoded sprite format: inventory icons, floor items, UI panels, fonts.
// Follows the format as documented by Paul Siramy.
import type { Box } from './dcc.ts';

export interface Dc6Frame {
  /** Relative to the sprite's origin. DC6 frames hang from their bottom-left corner at (offsetX, offsetY). */
  box: Box;
  /** The raw header values, for callers that position frames themselves (UI panels, fonts). */
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  /** Palette indices (0 = transparent), top row first, laid out over `box`. */
  pixels: Uint8Array;
}

export interface Dc6 {
  directions: number;
  framesPerDirection: number;
  /** [direction][frame]. Multi-direction files are often variants instead (gold piles by size). */
  frames: Dc6Frame[][];
}

const HEADER_SIZE = 24;
const FRAME_HEADER_SIZE = 32;
const END_OF_LINE = 0x80;

export function decodeDc6(data: Uint8Array): Dc6 {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getInt32(0, true) !== 6) throw new Error('Not a DC6 file');
  const directions = view.getUint32(16, true);
  const framesPerDirection = view.getUint32(20, true);
  const frames: Dc6Frame[][] = [];
  for (let d = 0; d < directions; d++) {
    const row: Dc6Frame[] = [];
    for (let f = 0; f < framesPerDirection; f++) {
      row.push(decodeFrame(data, view, view.getUint32(HEADER_SIZE + (d * framesPerDirection + f) * 4, true)));
    }
    frames.push(row);
  }
  return { directions, framesPerDirection, frames };
}

function decodeFrame(data: Uint8Array, view: DataView, offset: number): Dc6Frame {
  const flipped = view.getUint32(offset, true) !== 0;
  const width = view.getUint32(offset + 4, true);
  const height = view.getUint32(offset + 8, true);
  const offsetX = view.getInt32(offset + 12, true);
  const offsetY = view.getInt32(offset + 16, true);
  const length = view.getUint32(offset + 28, true);
  const pixels = new Uint8Array(width * height);

  // Rows run bottom-up unless the frame is flipped. Each byte is a line end, a transparent run (high bit set),
  // or a count of literal palette indices that follow.
  const start = offset + FRAME_HEADER_SIZE;
  const end = start + length;
  let x = 0;
  let y = flipped ? 0 : height - 1;
  for (let p = start; p < end; ) {
    const b = data[p++];
    if (b === END_OF_LINE) {
      x = 0;
      y += flipped ? 1 : -1;
    } else if (b & 0x80) {
      x += b & 0x7f;
    } else {
      for (let i = 0; i < b; i++, x++) {
        const index = data[p++];
        if (x < width && y >= 0 && y < height) pixels[x + y * width] = index;
      }
    }
  }
  return { box: { left: offsetX, top: offsetY - height, width, height }, width, height, offsetX, offsetY, pixels };
}
