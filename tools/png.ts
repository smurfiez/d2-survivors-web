// Minimal PNG encoder, so the extractor needs no image dependencies. It takes RGBA and writes the smallest lossless
// PNG it can: D2's art is 256-colour palette art, so most sheets become indexed colour (PLTE + tRNS) at the fewest
// bits a pixel that fit; the rest fall back to RGB(+colour key), grey or RGBA. Fully see-through pixels all become
// one see-through colour (their RGB never shows: browsers and Pixi premultiply alpha), so decoded pixels match.
import { constants, crc32, deflateSync } from 'node:zlib';

function chunk(type: string, body: Uint8Array) {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/** PNG colour types. */
const GREY = 0;
const RGB = 2;
const INDEXED = 3;
const GREY_ALPHA = 4;
const RGBA = 6;

interface Layout {
  colorType: number;
  bitDepth: number;
  /** Bytes per pixel for filtering (at least 1). */
  bpp: number;
  /** Bytes per scanline, without the filter byte. */
  stride: number;
  /** Unfiltered scanlines, back to back. */
  rows: Uint8Array;
  extra: Uint8Array[];
}

export function encodePng(width: number, height: number, rgba: Uint8Array) {
  const layout = choose(width, height, rgba);
  return assemble(width, height, layout, compress(layout, height));
}

/**
 * A palette image (one index a pixel; `palette` as [r, g, b] or [r, g, b, a] per index) as the smallest PNG, the same
 * as encodePng() of its colours: D2 palettes repeat colours and use a fraction of their 256 entries, so the PNG's own
 * palette keeps just the distinct colours used.
 */
export function encodeIndexed(width: number, height: number, indices: Uint8Array, palette: number[][]) {
  const words = palette.map(([r, g, b, a = 255]) => (a ? ((r << 24) | (g << 16) | (b << 8) | a) >>> 0 : 0));
  // Which of the 256 indices draw, then a lookup from each straight to its PNG palette entry: no per-pixel colours.
  const used = new Uint8Array(256);
  for (let i = 0; i < indices.length; i++) used[indices[i]] = 1;
  const colors = new Set<number>();
  for (let i = 0; i < 256; i++) if (used[i]) colors.add(words[i] ?? 0);
  const { order, extra } = sortedPalette(colors);
  const lookup = new Uint8Array(256);
  for (let i = 0; i < 256; i++) if (used[i]) lookup[i] = order.get(words[i] ?? 0)!;
  const remapped = new Uint8Array(indices.length);
  for (let i = 0; i < indices.length; i++) remapped[i] = lookup[indices[i]];
  const layout = indexedLayout(width, height, remapped, order.size, extra);
  return assemble(width, height, layout, compress(layout, height));
}

function assemble(width: number, height: number, { colorType, bitDepth, extra }: Layout, idat: Uint8Array) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([bitDepth, colorType, 0, 0, 0], 8); // no interlace
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...extra,
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  ];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    png.set(p, offset);
    offset += p.length;
  }
  return png;
}

/** The smallest colour type that holds every pixel exactly (see-through pixels as one see-through colour). */
function choose(width: number, height: number, rgba: Uint8Array): Layout {
  const count = width * height;
  const words = new Uint32Array(count);
  const source = new DataView(rgba.buffer, rgba.byteOffset, count * 4);
  let opaque = true;
  let binaryAlpha = true;
  let grey = true;
  for (let i = 0; i < count; i++) {
    const a = rgba[i * 4 + 3];
    if (a === 0) continue; // words[i] stays 0: transparent black
    const word = source.getUint32(i * 4); // big-endian RRGGBBAA
    words[i] = word;
    if (a !== 255) opaque = binaryAlpha = false;
    if (rgba[i * 4] !== rgba[i * 4 + 1] || rgba[i * 4] !== rgba[i * 4 + 2]) grey = false;
  }
  for (let i = 0; i < count; i++) {
    if (words[i] === 0) {
      opaque = false;
      break;
    }
  }

  // Indexed: up to 256 colours, see-through entries first so tRNS stays short.
  const colors = new Set<number>();
  for (let i = 0; i < count && colors.size <= 256; i++) colors.add(words[i]);
  if (colors.size <= 256) return indexed(width, height, words, colors);

  if (grey && (opaque || !binaryAlpha)) {
    // Grey or grey + alpha, 8 bits.
    const channels = opaque ? 1 : 2;
    const rows = new Uint8Array(count * channels);
    for (let i = 0; i < count; i++) {
      rows[i * channels] = words[i] >>> 24;
      if (!opaque) rows[i * 2 + 1] = words[i] & 255;
    }
    return { colorType: opaque ? GREY : GREY_ALPHA, bitDepth: 8, bpp: channels, stride: width * channels, rows, extra: [] };
  }

  if (opaque || binaryAlpha) {
    // RGB; see-through pixels take a colour no opaque pixel uses, named in tRNS.
    let key = -1;
    if (!opaque) {
      const used = new Set<number>();
      for (let i = 0; i < count; i++) if (words[i]) used.add(words[i] >>> 8);
      for (let c = 0; c < 1 << 24 && key < 0; c++) if (!used.has(c)) key = c;
    }
    if (opaque || key >= 0) {
      const rows = new Uint8Array(count * 3);
      for (let i = 0; i < count; i++) {
        const rgb = words[i] ? words[i] >>> 8 : key;
        rows[i * 3] = rgb >>> 16;
        rows[i * 3 + 1] = (rgb >>> 8) & 255;
        rows[i * 3 + 2] = rgb & 255;
      }
      const extra = key < 0 ? [] : [chunk('tRNS', new Uint8Array([0, key >>> 16, 0, (key >>> 8) & 255, 0, key & 255]))];
      return { colorType: RGB, bitDepth: 8, bpp: 3, stride: width * 3, rows, extra };
    }
  }

  const rows = new Uint8Array(count * 4);
  const view = new DataView(rows.buffer);
  for (let i = 0; i < count; i++) view.setUint32(i * 4, words[i]);
  return { colorType: RGBA, bitDepth: 8, bpp: 4, stride: width * 4, rows, extra: [] };
}

function indexed(width: number, height: number, words: Uint32Array, colors: Set<number>): Layout {
  const { order, extra } = sortedPalette(colors);
  const indices = new Uint8Array(words.length);
  // Runs of one colour (see-through, mostly) skip the lookup.
  let last = -1;
  let index = 0;
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== last) index = order.get((last = words[i]))!;
    indices[i] = index;
  }
  return indexedLayout(width, height, indices, order.size, extra);
}

/** Each colour's PNG palette entry and the PLTE (+ tRNS) chunks for them. */
function sortedPalette(colors: Set<number>) {
  // See-through entries first (so tRNS ends early), then the rest by brightness, for a stable order.
  const palette = [...colors].sort((a, b) => {
    const seeThrough = Number((b & 255) < 255) - Number((a & 255) < 255);
    if (seeThrough) return seeThrough;
    return luma(a) - luma(b) || a - b;
  });
  const rgba = palette.map((word) => [word >>> 24, (word >>> 16) & 255, (word >>> 8) & 255, word & 255]);
  return { order: new Map(palette.map((word, i) => [word, i])), extra: paletteChunks(rgba) };
}

/** Indices packed at the fewest bits a pixel that hold `entries` colours (rows padded to whole bytes). */
function indexedLayout(width: number, height: number, indices: Uint8Array, entries: number, extra: Uint8Array[]): Layout {
  const bitDepth = entries <= 2 ? 1 : entries <= 4 ? 2 : entries <= 16 ? 4 : 8;
  if (bitDepth === 8) return { colorType: INDEXED, bitDepth, bpp: 1, stride: width, rows: indices, extra };
  const perByte = 8 / bitDepth;
  const stride = Math.ceil(width / perByte);
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows[y * stride + Math.floor(x / perByte)] |= indices[y * width + x] << (8 - bitDepth * (1 + (x % perByte)));
  }
  return { colorType: INDEXED, bitDepth, bpp: 1, stride, rows, extra };
}

/** PLTE, and tRNS up to the last entry that isn't opaque. */
function paletteChunks(colors: number[][]) {
  const plte = new Uint8Array(colors.length * 3);
  colors.forEach(([r, g, b], i) => plte.set([r, g, b], i * 3));
  const alphas = colors.map((color) => color[3] ?? 255);
  const seeThrough = alphas.findLastIndex((a) => a < 255) + 1;
  return seeThrough ? [chunk('PLTE', plte), chunk('tRNS', new Uint8Array(alphas.slice(0, seeThrough)))] : [chunk('PLTE', plte)];
}

function luma(word: number) {
  return 299 * (word >>> 24) + 587 * ((word >>> 16) & 255) + 114 * ((word >>> 8) & 255);
}

const MAX_EFFORT = { level: 9, memLevel: 9, strategy: constants.Z_DEFAULT_STRATEGY };

/**
 * D2_COMPRESSION=fast trades size for time, for the desktop app's first launch: the files never leave the player's
 * disk, so a few hundred MB more matter less than minutes of waiting. Same pixels either way.
 */
export const FAST = process.env.D2_COMPRESSION === 'fast';
/** zlib's level in fast mode: its quickest matcher (levels 1–3), which still packs D2's flat palette art well. */
export const FAST_LEVEL = 1;
const FAST_EFFORT = { level: FAST_LEVEL };

/**
 * The image's IDAT payload at zlib's maximum effort, with the row filters that pack smallest. Palette images go
 * unfiltered: on D2's sheets that beat libpng's per-row pick every time (by 20% on average). Truecolour ones rank no
 * filter, each single filter and the per-row pick by least sum of absolute differences (libpng's heuristic) with a
 * quick deflate, then compress the best (and a runner-up within 1%) for real. In fast mode, they take the per-row pick
 * untried.
 */
function compress({ colorType, bpp, stride, rows }: Layout, height: number) {
  if (colorType === INDEXED) return deflateSync(filtered(rows, stride, height, bpp, 0), FAST ? FAST_EFFORT : MAX_EFFORT);
  if (FAST) return deflateSync(filtered(rows, stride, height, bpp, 'adaptive'), FAST_EFFORT);
  const plans = [0, 1, 2, 3, 4, 'adaptive'] as const;
  const ranked = plans
    .map((plan) => {
      const raw = filtered(rows, stride, height, bpp, plan);
      return { raw, quick: deflateSync(raw, { level: 6 }).length };
    })
    .sort((a, b) => a.quick - b.quick);
  let best: Uint8Array | null = null;
  for (const { raw, quick } of ranked.slice(0, 2)) {
    if (best && quick > ranked[0].quick * 1.01) break;
    const out = deflateSync(raw, MAX_EFFORT);
    if (!best || out.length < best.length) best = out;
  }
  return best!;
}

function filtered(rows: Uint8Array, stride: number, height: number, bpp: number, plan: number | 'adaptive') {
  const raw = new Uint8Array((stride + 1) * height);
  const zero = new Uint8Array(stride);
  const candidate = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const line = rows.subarray(y * stride, (y + 1) * stride);
    const prior = y ? rows.subarray((y - 1) * stride, y * stride) : zero;
    const out = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    if (plan !== 'adaptive') {
      raw[y * (stride + 1)] = plan;
      filterRow(plan, line, prior, bpp, out);
      continue;
    }
    let bestCost = Infinity;
    for (let type = 0; type < 5; type++) {
      filterRow(type, line, prior, bpp, candidate);
      let cost = 0;
      for (let i = 0; i < stride && cost < bestCost; i++) cost += candidate[i] < 128 ? candidate[i] : 256 - candidate[i];
      if (cost < bestCost) {
        bestCost = cost;
        raw[y * (stride + 1)] = type;
        out.set(candidate);
      }
    }
  }
  return raw;
}

function filterRow(type: number, line: Uint8Array, prior: Uint8Array, bpp: number, out: Uint8Array) {
  // One loop per filter type: a branch per byte costs more than the filtering.
  const n = line.length;
  const left = Math.min(bpp, n);
  if (type === 0) out.set(line);
  else if (type === 1) {
    for (let i = 0; i < left; i++) out[i] = line[i];
    for (let i = left; i < n; i++) out[i] = (line[i] - line[i - bpp]) & 255;
  } else if (type === 2) {
    for (let i = 0; i < n; i++) out[i] = (line[i] - prior[i]) & 255;
  } else if (type === 3) {
    for (let i = 0; i < left; i++) out[i] = (line[i] - (prior[i] >>> 1)) & 255;
    for (let i = left; i < n; i++) out[i] = (line[i] - ((line[i - bpp] + prior[i]) >>> 1)) & 255;
  } else {
    // Paeth, whose a and c are 0 left of the first pixel: it predicts b there.
    for (let i = 0; i < left; i++) out[i] = (line[i] - prior[i]) & 255;
    for (let i = left; i < n; i++) {
      const a = line[i - bpp];
      const b = prior[i];
      const c = prior[i - bpp];
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      out[i] = (line[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
    }
  }
}
