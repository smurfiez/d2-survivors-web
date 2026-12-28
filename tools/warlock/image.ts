// HOR-4429. The few picture operations the Warlock's art needs (crop, scale, place, fill a shape), in plain TypeScript
// over RGBA, so his part runs where the extraction runs: the desktop app's extract worker and the website's browser
// workers, neither of which has sharp. Scaling is render/resample.ts's Lanczos-3, as sharp's.
import { resizeRgba } from './render/resample.ts';

/** Straight (not premultiplied) RGBA, rows top down. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

export function blank(width: number, height: number): Rgba {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

/** The `width` × `height` rectangle at (left, top). */
export function crop(image: Rgba, left: number, top: number, width: number, height: number): Rgba {
  if (left < 0 || top < 0 || left + width > image.width || top + height > image.height) throw new Error(`crop ${left},${top} ${width}x${height} outside ${image.width}x${image.height}`);
  const out = blank(width, height);
  for (let y = 0; y < height; y++) {
    const from = ((top + y) * image.width + left) * 4;
    out.data.set(image.data.subarray(from, from + width * 4), y * width * 4);
  }
  return out;
}

/** Scaled to exactly `width` × `height` (sharp's fit: 'fill'); only down, as every HD source here is larger. */
export function resize(image: Rgba, width: number, height: number): Rgba {
  if (width === image.width && height === image.height) return { width, height, data: image.data.slice() };
  return { width, height, data: resizeRgba(image.data, image.width, image.height, width, height) };
}

/** Scaled to fit inside `width` × `height` keeping its shape, centred on clear pixels (sharp's fit: 'contain'). */
export function contain(image: Rgba, width: number, height: number): Rgba {
  const scale = Math.min(width / image.width, height / image.height, 1);
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const out = blank(width, height);
  over(out, resize(image, w, h), Math.floor((width - w) / 2), Math.floor((height - h) / 2));
  return out;
}

/** `top` drawn over `under` at (left, y), source-over, `opacity` times its alpha; what falls outside is dropped. */
export function over(under: Rgba, top: Rgba, left: number, y0: number, opacity = 1) {
  for (let y = 0; y < top.height; y++) {
    const ty = y0 + y;
    if (ty < 0 || ty >= under.height) continue;
    for (let x = 0; x < top.width; x++) {
      const tx = left + x;
      if (tx < 0 || tx >= under.width) continue;
      const s = (y * top.width + x) * 4;
      const a = (top.data[s + 3] / 255) * opacity;
      if (a <= 0) continue;
      const d = (ty * under.width + tx) * 4;
      const b = under.data[d + 3] / 255;
      const outA = a + b * (1 - a);
      for (let c = 0; c < 3; c++) under.data[d + c] = Math.round((top.data[s + c] * a + under.data[d + c] * b * (1 - a)) / outA);
      under.data[d + 3] = Math.round(outA * 255);
    }
  }
}

/** A polygon's coverage over a `width` × `height` image, 4 × 4 samples a pixel (0 to 1), by the even-odd rule. */
export function coverage(width: number, height: number, polygons: [number, number][][]): Float32Array {
  const out = new Float32Array(width * height);
  const S = 4;
  for (let sy = 0; sy < height * S; sy++) {
    const y = (sy + 0.5) / S;
    const xs: number[] = [];
    for (const poly of polygons)
      for (let i = 0; i < poly.length; i++) {
        const [x0, y0] = poly[i];
        const [x1, y1] = poly[(i + 1) % poly.length];
        if (y0 <= y !== y1 <= y) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, Math.ceil(xs[i] * S - 0.5));
      const to = Math.min(width * S - 1, Math.floor(xs[i + 1] * S - 0.5));
      for (let sx = from; sx <= to; sx++) out[Math.floor(sy / S) * width + Math.floor(sx / S)] += 1 / (S * S);
    }
  }
  return out;
}

/** A solid colour through a coverage mask, as an image to lay over another. */
export function painted(width: number, height: number, mask: Float32Array, [r, g, b]: readonly number[]): Rgba {
  const out = blank(width, height);
  for (let i = 0; i < mask.length; i++) {
    const a = Math.min(1, mask[i]);
    if (a > 0) out.data.set([r, g, b, Math.round(a * 255)], i * 4);
  }
  return out;
}

/** The outline of a mask `px` wide around its shape (what an SVG stroke of that width adds outside a fill). */
export function grown(width: number, height: number, mask: Float32Array, px: number): Float32Array {
  const out = new Float32Array(mask.length);
  const r = Math.ceil(px);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let most = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || yy >= height || xx < 0 || xx >= width || dx * dx + dy * dy > px * px + 0.5) continue;
          most = Math.max(most, mask[yy * width + xx]);
        }
      out[y * width + x] = most;
    }
  return out;
}
