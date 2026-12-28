// A PNG decoded in JS, without a canvas (HOR-408): where the browser tampers with canvas readback (Brave's Shields,
// fingerprint blockers), getImageData hands back noise, so the bitmap fonts (ui.ts) read their atlases from here
// instead. It reads what tools/png.ts writes: grey, RGB, indexed (1-8 bits), grey + alpha and RGBA, 8 bits a channel
// but for the palette, with PLTE and tRNS, not interlaced. The zlib stream goes through the browser's own inflate.

export interface DecodedPng {
  width: number;
  height: number;
  /** RGBA, not premultiplied, as getImageData gives it. */
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** zlib's inflate, through DecompressionStream ('deflate' is the zlib format PNG's IDAT uses). */
export async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Channels a pixel by colour type. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export async function decodePng(bytes: Uint8Array, unzip: (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array> = inflate): Promise<DecodedPng> {
  if (SIGNATURE.some((b, i) => bytes[i] !== b)) throw new Error('not a PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = 0;
  let palette: Uint8Array | null = null;
  let alpha: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let p = 8; p + 8 <= bytes.length; ) {
    const length = view.getUint32(p);
    const kind = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
    const body = bytes.subarray(p + 8, p + 8 + length);
    if (kind === 'IHDR') {
      width = view.getUint32(p + 8);
      height = view.getUint32(p + 12);
      depth = body[8];
      type = body[9];
      if (body[12]) throw new Error('interlaced PNG');
    } else if (kind === 'PLTE') palette = body;
    else if (kind === 'tRNS') alpha = body;
    else if (kind === 'IDAT') idat.push(body);
    else if (kind === 'IEND') break;
    p += 12 + length;
  }
  const channels = CHANNELS[type];
  if (!width || !height || !channels || (type !== 3 && type !== 0 && depth !== 8) || depth > 8) throw new Error(`PNG type ${type} at ${depth} bits`);
  const joined = new Uint8Array(new ArrayBuffer(idat.reduce((n, c) => n + c.length, 0)));
  idat.reduce((at, chunk) => (joined.set(chunk, at), at + chunk.length), 0);
  const raw = await unzip(joined);

  const bits = channels * depth;
  const stride = Math.ceil((width * bits) / 8);
  const bpp = Math.max(1, bits >> 3);
  if (raw.length < height * (stride + 1)) throw new Error('PNG data too short');
  const out = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  let prev = new Uint8Array(stride);
  let row = new Uint8Array(stride);
  // tRNS for grey and RGB: the one colour that is see-through, as 16-bit samples.
  const samples = alpha && (type === 0 || type === 2) ? new DataView(alpha.buffer, alpha.byteOffset, alpha.byteLength) : null;
  const key = samples ? Array.from({ length: type === 0 ? 1 : 3 }, (_, i) => samples.getUint16(i * 2)) : null;
  const scale = type === 0 ? 255 / ((1 << depth) - 1) : 1;
  for (let y = 0, q = 0; y < height; y++) {
    const filter = raw[q++];
    row.set(raw.subarray(q, q + stride));
    q += stride;
    unfilter(filter, row, prev, bpp);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 3 || (type === 0 && depth < 8)) {
        const sample = (row[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
        if (type === 3) {
          out[o] = palette?.[sample * 3] ?? 0;
          out[o + 1] = palette?.[sample * 3 + 1] ?? 0;
          out[o + 2] = palette?.[sample * 3 + 2] ?? 0;
          out[o + 3] = alpha && sample < alpha.length ? alpha[sample] : 255;
        } else {
          out[o] = out[o + 1] = out[o + 2] = Math.round(sample * scale);
          out[o + 3] = key && sample === key[0] ? 0 : 255;
        }
      } else if (type === 0) {
        out[o] = out[o + 1] = out[o + 2] = row[x];
        out[o + 3] = key && row[x] === key[0] ? 0 : 255;
      } else if (type === 2) {
        const [r, g, b] = [row[x * 3], row[x * 3 + 1], row[x * 3 + 2]];
        out.set([r, g, b, key && r === key[0] && g === key[1] && b === key[2] ? 0 : 255], o);
      } else if (type === 4) {
        out[o] = out[o + 1] = out[o + 2] = row[x * 2];
        out[o + 3] = row[x * 2 + 1];
      } else {
        out.set(row.subarray(x * 4, x * 4 + 4), o);
      }
    }
    [prev, row] = [row, prev];
  }
  return { width, height, data: out };
}

/** Undoes a scanline's filter in place, against the row above. */
function unfilter(filter: number, row: Uint8Array, prev: Uint8Array, bpp: number) {
  for (let i = 0; i < row.length; i++) {
    const a = i >= bpp ? row[i - bpp] : 0;
    const b = prev[i];
    const c = i >= bpp ? prev[i - bpp] : 0;
    if (filter === 1) row[i] += a;
    else if (filter === 2) row[i] += b;
    else if (filter === 3) row[i] += (a + b) >> 1;
    else if (filter === 4) {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
  }
}
