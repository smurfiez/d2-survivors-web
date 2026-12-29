import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";

const QUALITY = constants.BROTLI_PARAM_QUALITY;
const SIZE_HINT = constants.BROTLI_PARAM_SIZE_HINT;

export function encodeDetail(payload) {
  const raw = Buffer.from(JSON.stringify(payload), "utf8");
  return brotliCompressSync(raw, {
    params: { [QUALITY]: 11, [SIZE_HINT]: raw.length },
  });
}

export function decodeDetail(buffer) {
  const text = brotliDecompressSync(Buffer.from(buffer)).toString("utf8");
  return JSON.parse(text);
}
