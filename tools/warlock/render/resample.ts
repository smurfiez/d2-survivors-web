// Downscaling RGBA with a Lanczos-3 filter, in plain TypeScript so the bake runs anywhere, Node or a Web Worker.
//
// The prototype downscaled with sharp (libvips 8.18), and the baked sheets are tuned on its look, so this follows what
// libvips does, measured against it: colour premultiplied by alpha and kept as bytes; per axis, vertical then
// horizontal, a box average by the whole part of half the ratio, then Lanczos-3 for the rest with 12-bit fixed-point
// weights and sample centres aligned; un-premultiplied at the end, truncating. Against sharp it differs in about 0.2%
// of bytes, by 1 to 3.

const LOBES = 3;
/** libvips' VIPS_INTERPOLATE_SHIFT: the weights' fixed-point bits. */
const SHIFT = 12;

/** The Lanczos-3 kernel: sinc(x) sinc(x / 3) inside three lobes. */
export function lanczos3(x: number): number {
  if (x === 0) return 1;
  if (x <= -LOBES || x >= LOBES) return 0;
  const px = Math.PI * x;
  return (LOBES * Math.sin(px) * Math.sin(px / LOBES)) / (px * px);
}

/**
 * One axis of an RGBA image: `length` samples along it, `lanes` across, the byte steps of each in the source and the
 * output, and the span of samples and lanes that may be non-zero. A frame is mostly clear, and a clear stretch filters
 * to clear: only the span is computed.
 */
interface Axis {
  length: number;
  lanes: number;
  along: number;
  across: number;
  outAlong: number;
  outAcross: number;
  /** Samples [from, to) along and lanes [laneFrom, laneTo) across hold everything non-zero. */
  from: number;
  to: number;
  laneFrom: number;
  laneTo: number;
}

/** What may be non-zero: columns [x0, x1) and rows [y0, y1). */
interface Span {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function axis(width: number, height: number, vertical: boolean, outWidth: number, span: Span): Axis {
  return vertical
    ? { length: height, lanes: width, along: width * 4, across: 4, outAlong: outWidth * 4, outAcross: 4, from: span.y0, to: span.y1, laneFrom: span.x0, laneTo: span.x1 }
    : { length: width, lanes: height, along: 4, across: width * 4, outAlong: 4, outAcross: outWidth * 4, from: span.x0, to: span.x1, laneFrom: span.y0, laneTo: span.y1 };
}

/** Averages each run of `k` samples along the axis (rounded): `length` becomes floor(length / k). Returns the new span. */
function shrink(src: Uint8Array, a: Axis, k: number, out: Uint8Array): [number, number] {
  const first = Math.floor(a.from / k);
  const last = Math.min(Math.floor(a.length / k), Math.ceil(a.to / k));
  for (let lane = a.laneFrom; lane < a.laneTo; lane++)
    for (let i = first; i < last; i++) {
      const o = lane * a.outAcross + i * a.outAlong;
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let j = 0; j < k; j++) sum += src[lane * a.across + (i * k + j) * a.along + c];
        out[o + c] = Math.floor((sum + k / 2) / k);
      }
    }
  return [first, last];
}

/** Lanczos-3 from `length` samples to `to` along the axis. Past an edge the edge sample repeats. Returns the new span. */
function reduce(src: Uint8Array, a: Axis, to: number, out: Uint8Array): [number, number] {
  const ratio = a.length / to;
  const points = Math.round(2 * LOBES * ratio) + 1;
  const weights = new Int32Array(points);
  const offsets = new Int32Array(points);
  let first = to;
  let last = 0;
  for (let i = 0; i < to; i++) {
    const centre = (i + 0.5) * ratio - 0.5;
    const start = Math.floor(centre) - Math.floor(points / 2) + 1;
    // Clamped, the taps still reach only the edge sample: skip outputs whose taps all fall outside the span.
    if (Math.min(a.length - 1, start + points - 1) < a.from || Math.max(0, start) >= a.to) continue;
    first = Math.min(first, i);
    last = i + 1;
    let sum = 0;
    for (let k = 0; k < points; k++) sum += lanczos3((start + k - centre) / ratio);
    for (let k = 0; k < points; k++) {
      weights[k] = Math.round((lanczos3((start + k - centre) / ratio) / sum) * (1 << SHIFT));
      offsets[k] = Math.min(a.length - 1, Math.max(0, start + k)) * a.along;
    }
    for (let lane = a.laneFrom; lane < a.laneTo; lane++) {
      const o = lane * a.outAcross + i * a.outAlong;
      const base = lane * a.across;
      for (let c = 0; c < 4; c++) {
        let acc = 0;
        for (let k = 0; k < points; k++) acc += weights[k] * src[base + offsets[k] + c];
        const v = (acc + (1 << (SHIFT - 1))) >> SHIFT;
        out[o + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
  return first < last ? [first, last] : [0, 0];
}

/** Downscales one axis: the box part, then Lanczos-3 for the rest. Returns the new image, its size and span. */
function downscaleAxis(src: Uint8Array, width: number, height: number, span: Span, vertical: boolean, to: number) {
  const from = vertical ? height : width;
  const box = Math.max(1, Math.floor(from / to / 2));
  const along = (range: [number, number]): Span =>
    vertical ? { ...span, y0: range[0], y1: range[1] } : { ...span, x0: range[0], x1: range[1] };
  if (box > 1) {
    const shrunk = Math.floor(from / box);
    const w = vertical ? width : shrunk;
    const h = vertical ? shrunk : height;
    const out = new Uint8Array(w * h * 4);
    span = along(shrink(src, axis(width, height, vertical, w, span), box, out));
    src = out;
    width = w;
    height = h;
  }
  const w = vertical ? width : to;
  const h = vertical ? to : height;
  const out = new Uint8Array(w * h * 4);
  span = along(reduce(src, axis(width, height, vertical, w, span), to, out));
  return { image: out, width: w, height: h, span };
}

/**
 * Downscales RGBA (`width` x `height`) to `toWidth` x `toHeight`; neither side may grow. With `consume`, the source is
 * premultiplied in place rather than copied (the caller no longer needs it).
 */
export function resizeRgba(
  src: Uint8Array,
  width: number,
  height: number,
  toWidth: number,
  toHeight: number,
  consume = false,
): Uint8Array {
  if (toWidth > width || toHeight > height) throw new Error('resizeRgba only downscales');
  const pre = consume ? src : new Uint8Array(src.length);
  const span: Span = { x0: width, x1: 0, y0: height, y1: 0 };
  for (let i = 0; i < src.length; i += 4) {
    const alpha = src[i + 3];
    if (!alpha) {
      pre.fill(0, i, i + 4); // premultiplied, a clear pixel is all zero
      continue;
    }
    const a = alpha / 255;
    pre[i] = Math.round(src[i] * a);
    pre[i + 1] = Math.round(src[i + 1] * a);
    pre[i + 2] = Math.round(src[i + 2] * a);
    pre[i + 3] = alpha;
    const x = (i >> 2) % width;
    const y = Math.floor((i >> 2) / width);
    span.x0 = Math.min(span.x0, x);
    span.x1 = Math.max(span.x1, x + 1);
    span.y0 = Math.min(span.y0, y);
    span.y1 = Math.max(span.y1, y + 1);
  }
  if (span.x1 === 0) return new Uint8Array(toWidth * toHeight * 4);
  const tall = downscaleAxis(pre, width, height, span, true, toHeight);
  const { image } = downscaleAxis(tall.image, tall.width, tall.height, tall.span, false, toWidth);
  for (let i = 0; i < image.length; i += 4) {
    const a = image[i + 3];
    for (let c = 0; c < 3; c++) image[i + c] = a ? Math.min(255, Math.trunc((image[i + c] * 255) / a)) : 0;
  }
  return image;
}
