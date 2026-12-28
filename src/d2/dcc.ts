// Decoder for DCC, D2's compressed animation format (monsters, characters, missiles).
// Follows the format as documented by Paul Siramy and implemented in OpenDiablo2.
import { BitReader } from './bits.ts';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Palette indices (0 = transparent) laid out over its direction's bounding box. */
export interface DccFrame {
  pixels: Uint8Array;
}

export interface DccDirection {
  /** Relative to the sprite's origin, which sits at the unit's feet. */
  box: Box;
  frames: DccFrame[];
}

export interface Dcc {
  framesPerDirection: number;
  directions: DccDirection[];
}

const BIT_WIDTHS = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 26, 28, 30, 32];
const PIXELS_IN_MASK = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  lastW: number;
  lastH: number;
  lastX: number;
  lastY: number;
}

interface FrameLayout {
  box: Box;
  hCells: number;
  vCells: number;
  cells: Cell[];
}

interface PixelEntry {
  value: number[];
  frame: number;
  cellIndex: number;
}

export function decodeDcc(data: Uint8Array): Dcc {
  if (data[0] !== 0x74) throw new Error('Not a DCC file');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const directionCount = data[2];
  const framesPerDirection = view.getUint32(3, true);
  const directions: DccDirection[] = [];
  for (let d = 0; d < directionCount; d++) {
    directions.push(decodeDirection(data, view.getUint32(15 + d * 4, true), framesPerDirection));
  }
  return { framesPerDirection, directions };
}

function decodeDirection(data: Uint8Array, byteOffset: number, frameCount: number): DccDirection {
  const bits = new BitReader(data, byteOffset * 8);
  bits.bits(32); // decoded size
  const compression = bits.bits(2);
  const variable0Bits = BIT_WIDTHS[bits.bits(4)];
  const widthBits = BIT_WIDTHS[bits.bits(4)];
  const heightBits = BIT_WIDTHS[bits.bits(4)];
  const xBits = BIT_WIDTHS[bits.bits(4)];
  const yBits = BIT_WIDTHS[bits.bits(4)];
  const optionalBits = BIT_WIDTHS[bits.bits(4)];
  const codedBytesBits = BIT_WIDTHS[bits.bits(4)];

  const frames: FrameLayout[] = [];
  for (let f = 0; f < frameCount; f++) {
    bits.bits(variable0Bits);
    const width = bits.bits(widthBits);
    const height = bits.bits(heightBits);
    const x = bits.signed(xBits);
    const y = bits.signed(yBits);
    bits.bits(optionalBits);
    bits.bits(codedBytesBits);
    if (bits.bits(1)) throw new Error('Bottom-up DCC frames are not supported');
    frames.push({ box: { left: x, top: y - height + 1, width, height }, hCells: 0, vCells: 0, cells: [] });
  }
  if (optionalBits > 0) throw new Error('DCC optional frame data is not supported');

  const equalCellsSize = compression & 2 ? bits.bits(20) : 0;
  const pixelMaskSize = bits.bits(20);
  const encodingTypeSize = compression & 1 ? bits.bits(20) : 0;
  const rawPixelsSize = compression & 1 ? bits.bits(20) : 0;

  const paletteEntries: number[] = [];
  for (let i = 0; i < 256; i++) if (bits.bits(1)) paletteEntries.push(i);

  const equalCells = bits.fork();
  bits.skip(equalCellsSize);
  const pixelMask = bits.fork();
  bits.skip(pixelMaskSize);
  const encodingType = bits.fork();
  bits.skip(encodingTypeSize);
  const rawPixels = bits.fork();
  bits.skip(rawPixelsSize);
  const codes = bits.fork();

  const box = unionBox(frames.map((f) => f.box));
  const hCells = 1 + Math.floor((box.width - 1) / 4);
  const vCells = 1 + Math.floor((box.height - 1) / 4);
  const directionCells: Cell[] = [];
  for (let y = 0; y < vCells; y++) {
    for (let x = 0; x < hCells; x++) {
      const w = x === hCells - 1 ? box.width - 4 * (hCells - 1) : 4;
      const h = y === vCells - 1 ? box.height - 4 * (vCells - 1) : 4;
      directionCells.push({ x: x * 4, y: y * 4, w, h, lastW: -1, lastH: -1, lastX: 0, lastY: 0 });
    }
  }
  for (const frame of frames) layoutFrameCells(frame, box);

  // Pass 1: decode which palette entries each 4×4 cell uses, per frame.
  const buffer: PixelEntry[] = [];
  const cellBuffer: (PixelEntry | null)[] = new Array(hCells * vCells).fill(null);
  frames.forEach((frame, frameIndex) => {
    const originX = Math.floor((frame.box.left - box.left) / 4);
    const originY = Math.floor((frame.box.top - box.top) / 4);
    for (let cy = 0; cy < frame.vCells; cy++) {
      for (let cx = 0; cx < frame.hCells; cx++) {
        const current = originX + cx + (originY + cy) * hCells;
        const previous = cellBuffer[current];
        let mask = 0x0f;
        if (previous) {
          const unchanged = equalCellsSize > 0 ? equalCells.bits(1) : 0;
          if (unchanged) continue;
          mask = pixelMask.bits(4);
        }
        const stack = [0, 0, 0, 0];
        let last = 0;
        let decoded = 0;
        const count = PIXELS_IN_MASK[mask];
        const raw = count !== 0 && encodingTypeSize > 0 ? encodingType.bits(1) : 0;
        for (let i = 0; i < count; i++) {
          if (raw) {
            stack[i] = rawPixels.bits(8);
          } else {
            stack[i] = last;
            let step = codes.bits(4);
            stack[i] += step;
            while (step === 15) {
              step = codes.bits(4);
              stack[i] += step;
            }
          }
          if (stack[i] === last) {
            stack[i] = 0;
            break;
          }
          last = stack[i];
          decoded++;
        }
        const entry: PixelEntry = { value: [0, 0, 0, 0], frame: frameIndex, cellIndex: cx + cy * frame.hCells };
        let next = decoded - 1;
        for (let i = 0; i < 4; i++) {
          if (mask & (1 << i)) entry.value[i] = next >= 0 ? stack[next--] : 0;
          else entry.value[i] = previous!.value[i];
        }
        cellBuffer[current] = entry;
        buffer.push(entry);
      }
    }
  });
  for (const entry of buffer) for (let i = 0; i < 4; i++) entry.value[i] = paletteEntries[entry.value[i]] ?? 0;

  // Pass 2: paint each frame cell by cell, reusing unchanged cells from earlier frames.
  const stride = box.width;
  const canvas = new Uint8Array(stride * box.height);
  let next = 0;
  const decodedFrames: DccFrame[] = frames.map((frame, frameIndex) => {
    const pixels = new Uint8Array(stride * box.height);
    for (let c = 0; c < frame.cells.length; c++) {
      const cell = frame.cells[c];
      const shared = directionCells[Math.floor(cell.x / 4) + Math.floor(cell.y / 4) * hCells];
      const entry = buffer[next];
      // The cell's top-left pixel; its rows follow `stride` apart.
      const origin = cell.x + cell.y * stride;
      if (!entry || entry.frame !== frameIndex || entry.cellIndex !== c) {
        if (cell.w !== shared.lastW || cell.h !== shared.lastH) {
          for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) canvas[origin + x + y * stride] = 0;
        } else {
          const from = shared.lastX + shared.lastY * stride;
          for (let y = 0; y < cell.h; y++) {
            for (let x = 0; x < cell.w; x++) canvas[origin + x + y * stride] = canvas[from + x + y * stride];
          }
          copyCell(canvas, pixels, origin, stride, cell);
        }
      } else {
        if (entry.value[0] === entry.value[1]) {
          for (let y = 0; y < cell.h; y++) for (let x = 0; x < cell.w; x++) canvas[origin + x + y * stride] = entry.value[0];
        } else {
          const width = entry.value[1] === entry.value[2] ? 1 : 2;
          for (let y = 0; y < cell.h; y++) {
            for (let x = 0; x < cell.w; x++) canvas[origin + x + y * stride] = entry.value[codes.bits(width)];
          }
        }
        copyCell(canvas, pixels, origin, stride, cell);
        next++;
      }
      shared.lastW = cell.w;
      shared.lastH = cell.h;
      shared.lastX = cell.x;
      shared.lastY = cell.y;
    }
    return { pixels };
  });

  return { box, frames: decodedFrames };
}

/** A cell's pixels from the canvas into a frame, at the same place. */
function copyCell(canvas: Uint8Array, pixels: Uint8Array, origin: number, stride: number, cell: Cell) {
  for (let y = 0; y < cell.h; y++) {
    const row = origin + y * stride;
    for (let x = 0; x < cell.w; x++) pixels[row + x] = canvas[row + x];
  }
}

/** Splits a frame into cells aligned with its direction's 4×4 grid. */
function layoutFrameCells(frame: FrameLayout, box: Box) {
  const split = (size: number, first: number) => {
    let count: number;
    if (size - first <= 1) {
      count = 1;
    } else {
      const rest = size - first - 1;
      count = 2 + Math.floor(rest / 4) - (rest % 4 === 0 ? 1 : 0);
    }
    if (count === 1) return [size];
    return [first, ...new Array<number>(count - 2).fill(4), size - first - 4 * (count - 2)];
  };
  const widths = split(frame.box.width, 4 - ((frame.box.left - box.left) % 4));
  const heights = split(frame.box.height, 4 - ((frame.box.top - box.top) % 4));
  frame.hCells = widths.length;
  frame.vCells = heights.length;
  let y = frame.box.top - box.top;
  for (const h of heights) {
    let x = frame.box.left - box.left;
    for (const w of widths) {
      frame.cells.push({ x, y, w, h, lastW: -1, lastH: -1, lastX: 0, lastY: 0 });
      x += w;
    }
    y += h;
  }
}

export function unionBox(boxes: Box[]): Box {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const b of boxes) {
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.left + b.width - 1);
    bottom = Math.max(bottom, b.top + b.height - 1);
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}
