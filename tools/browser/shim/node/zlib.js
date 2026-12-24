// `zlib` shim over the vendored fflate build.
import * as fflate from "../vendor/fflate.js";

function toBytes(data) {
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new TypeError("zlib shim: expected a string or Uint8Array");
}

/** gzip decompress (matches node:zlib.gunzipSync). */
export function gunzipSync(data, opts) {
  return fflate.gunzipSync(toBytes(data), opts);
}

/** gzip compress (matches node:zlib.gzipSync). */
export function gzipSync(data, opts) {
  return fflate.gzipSync(toBytes(data), opts);
}

/** zlib-wrapped inflate (matches node:zlib.inflateSync); falls back to raw deflate. */
export function inflateSync(data, opts) {
  const bytes = toBytes(data);
  try {
    return fflate.unzlibSync(bytes, opts);
  } catch {
    return fflate.inflateSync(bytes, opts);
  }
}

/** zlib-wrapped deflate (matches node:zlib.deflateSync). */
export function deflateSync(data, opts) {
  return fflate.zlibSync(toBytes(data), opts);
}

/** Raw deflate (matches node:zlib.deflateRawSync). */
export function deflateRawSync(data, opts) {
  return fflate.deflateSync(toBytes(data), opts);
}

/** Raw inflate (matches node:zlib.inflateRawSync). */
export function inflateRawSync(data, opts) {
  return fflate.inflateSync(toBytes(data), opts);
}

const zlib = {
  gunzipSync,
  gzipSync,
  inflateSync,
  deflateSync,
  deflateRawSync,
  inflateRawSync,
};
export default zlib;
