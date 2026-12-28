// D2R's .texture albedos: a 40-byte header, then BC3 (DXT5) blocks of the largest mip first.

export interface Texture {
  width: number;
  height: number;
  /** RGBA, row by row. */
  rgba: Uint8Array;
}

/** BC3's pixel format id in a D2R .texture header (byte 4). */
const BC3 = 62;

/** Decodes the largest mip of a D2R BC3 .texture. `name` only names the file in an error. */
export function decodeTexture(bytes: Uint8Array, name: string): Texture {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 44) throw new Error(`Unsupported texture ${name}: too short`);
  const width = dv.getUint32(8, true);
  const height = dv.getUint32(12, true);
  const start = 40 + dv.getUint32(40, true);
  // The rasterizer wraps texture coordinates with a mask, so the sides must be powers of two.
  if (bytes[4] !== BC3 || width & (width - 1) || height & (height - 1) || start + width * height > bytes.length)
    throw new Error(`Unsupported texture ${name}: format ${bytes[4]}, ${width}x${height}`);
  return { width, height, rgba: decodeBc3(bytes.subarray(start), width, height) };
}

const rgb565 = (n: number) => [((n >> 11) * 255) / 31, (((n >> 5) & 63) * 255) / 63, ((n & 31) * 255) / 31];
/** Colour selector to the weight of the second endpoint: BC3 always uses four colours. */
const COLOUR_WEIGHT = [0, 1, 1 / 3, 2 / 3];

/**
 * BC3 blocks to RGBA. Interpolated values aren't rounded but truncated, as the prototype's Buffer stores did: the
 * baked sheets match it.
 */
export function decodeBc3(blocks: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  const dv = new DataView(blocks.buffer, blocks.byteOffset, blocks.byteLength);
  let p = 0;
  for (let y = 0; y < height; y += 4)
    for (let x = 0; x < width; x += 4, p += 16) {
      const a = blocks[p];
      const d = blocks[p + 1];
      // 16 three-bit alpha selectors in 48 bits: past 32 bits, so plain arithmetic rather than shifts.
      let alphaBits = dv.getUint32(p + 2, true) + dv.getUint16(p + 6, true) * 2 ** 32;
      let colourBits = dv.getUint32(p + 12, true);
      const c0 = rgb565(dv.getUint16(p + 8, true));
      const c1 = rgb565(dv.getUint16(p + 10, true));
      for (let j = 0; j < 16; j++) {
        const i = 4 * ((y + (j >> 2)) * width + x + (j & 3));
        const q = COLOUR_WEIGHT[colourBits & 3];
        const v = alphaBits % 8;
        alphaBits = Math.floor(alphaBits / 8);
        colourBits >>>= 2;
        for (let l = 0; l < 3; l++) out[i + l] = c0[l] * (1 - q) + c1[l] * q;
        out[i + 3] =
          v === 0 ? a : v === 1 ? d : a > d ? a + ((d - a) * (v - 1)) / 7 : v < 6 ? a + ((d - a) * (v - 1)) / 5 : v === 6 ? 0 : 255;
      }
    }
  return out;
}
