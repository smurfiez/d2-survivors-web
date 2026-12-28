// node:zlib for the extraction's browser workers (HOR-491): the PNG writer (tools/png.ts) and Gear's deflated sheets
// need a synchronous deflate, which a browser doesn't have (CompressionStream is asynchronous, and the extractors
// write as they go). pako's, in the same zlib format and at the same levels; its bytes differ from Node's zlib but
// inflate to the same pixels. And PNG's CRC-32.
/// <reference path="./pako.d.ts" />
import pako from 'pako';

export const constants = { Z_DEFAULT_STRATEGY: 0, Z_FILTERED: 1, Z_HUFFMAN_ONLY: 2, Z_RLE: 3, Z_FIXED: 4 };

interface Options {
  level?: number;
  memLevel?: number;
  strategy?: number;
}

export function deflateSync(data: Uint8Array, options: Options = {}) {
  return pako.deflate(data, { level: options.level ?? 6, memLevel: options.memLevel ?? 8, strategy: options.strategy ?? 0 });
}

export function inflateSync(data: Uint8Array) {
  return pako.inflate(data);
}

let table: Uint32Array | null = null;

/** CRC-32 (ISO-HDLC, as PNG and zlib's crc32 compute it), continuing from `value`. */
export function crc32(data: Uint8Array | string, value = 0) {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let crc = (value ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export default { constants, deflateSync, inflateSync, crc32 };
