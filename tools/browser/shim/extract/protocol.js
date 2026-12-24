// SharedArrayBuffer layout for the extraction sync-FS broker.
// 32-byte Int32 header:
//   [state, op, status, pathLen, offsetLo, offsetHi, length, dataLen]
// followed by the UTF-8 path bytes, then the payload region.

export const HEADER_BYTES = 32;
export const HEADER_FIELDS = 8;

export const STATE_IDLE = 0;
export const STATE_REQUEST = 1;
export const STATE_RESPONSE = 2;

export const READ = 1;
export const STAT = 2;
export const READDIR = 3;

const VALID_OPS = new Set([READ, STAT, READDIR]);
const TWO32 = 0x100000000;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

function assertNonNegInt(name, value) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
  return value;
}

function checkCapacity(view, needed, what) {
  if (needed > view.u8.length) {
    throw new RangeError(`${what} overflow: need ${needed} bytes, buffer has ${view.u8.length}`);
  }
}

export function createView(sab) {
  if (!sab || typeof sab.byteLength !== "number") {
    throw new TypeError("createView expects a SharedArrayBuffer or ArrayBuffer");
  }
  if (sab.byteLength < HEADER_BYTES) {
    throw new RangeError(`shared buffer too small: need at least ${HEADER_BYTES} bytes, got ${sab.byteLength}`);
  }
  return {
    i32: new Int32Array(sab, 0, HEADER_FIELDS),
    u8: new Uint8Array(sab),
  };
}

function splitOffset(offset) {
  assertNonNegInt("offset", offset);
  if (offset >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError("offset must be smaller than Number.MAX_SAFE_INTEGER");
  }
  const lo = offset % TWO32;
  const hi = Math.floor(offset / TWO32);
  return [lo | 0, hi | 0];
}

function joinOffset(lo, hi) {
  const offset = (lo >>> 0) + (hi >>> 0) * TWO32;
  if (!Number.isSafeInteger(offset)) {
    throw new RangeError("offset does not fit in a safe integer");
  }
  return offset;
}

export function encodeRequest(view, { op, path, offset = 0, length = 0 } = {}) {
  if (!VALID_OPS.has(op)) {
    throw new RangeError(`unknown op: ${op}`);
  }
  if (typeof path !== "string") {
    throw new TypeError("path must be a string");
  }
  assertNonNegInt("length", length);
  const pathBytes = encoder.encode(path);
  const pathLen = pathBytes.length;
  const payloadStart = HEADER_BYTES + pathLen;
  checkCapacity(view, payloadStart, "request path");
  if (pathLen > 0x7fffffff) {
    throw new RangeError("path too long");
  }

  const { i32, u8 } = view;
  const [offsetLo, offsetHi] = splitOffset(offset);

  i32[1] = op | 0;
  i32[2] = 0;
  i32[3] = pathLen | 0;
  i32[4] = offsetLo;
  i32[5] = offsetHi;
  i32[6] = length | 0;
  i32[7] = 0;
  u8.set(pathBytes, HEADER_BYTES);
  Atomics.store(i32, 0, STATE_REQUEST);
}

export function decodeRequest(view) {
  const { i32, u8 } = view;
  const op = i32[1] | 0;
  if (!VALID_OPS.has(op)) {
    throw new RangeError(`unknown op: ${op}`);
  }
  const pathLen = i32[3];
  if (pathLen < 0) {
    throw new RangeError(`invalid pathLen: ${pathLen}`);
  }
  const offset = joinOffset(i32[4], i32[5]);
  const length = i32[6];
  if (length < 0) {
    throw new RangeError(`invalid length: ${length}`);
  }
  const pathEnd = HEADER_BYTES + pathLen;
  checkCapacity(view, pathEnd, "request path");
  const dataLen = i32[7];
  if (dataLen < 0 || HEADER_BYTES + pathLen + dataLen > u8.length) {
    throw new RangeError("request payload out of bounds");
  }
  // Browsers reject TextDecoder.decode() on SharedArrayBuffer-backed views;
  // slice() copies the path bytes into a non-shared Uint8Array first.
  const path = decoder.decode(u8.slice(HEADER_BYTES, pathEnd));
  return { op, path, offset, length };
}

export function encodeResponse(view, { status = 0, data = new Uint8Array(0) } = {}) {
  if (typeof status !== "number" || !Number.isInteger(status)) {
    throw new TypeError("status must be an integer");
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const dataLen = bytes.length;
  const payloadStart = HEADER_BYTES;
  checkCapacity(view, payloadStart + dataLen, "response payload");

  const { i32, u8 } = view;
  i32[1] = 0;
  i32[2] = status | 0;
  i32[3] = 0;
  i32[4] = 0;
  i32[5] = 0;
  i32[6] = 0;
  i32[7] = dataLen | 0;
  u8.set(bytes, payloadStart);
  Atomics.store(i32, 0, STATE_RESPONSE);
}

export function decodeResponse(view) {
  const { i32, u8 } = view;
  const status = i32[2] | 0;
  const pathLen = i32[3];
  if (pathLen < 0 || HEADER_BYTES + pathLen > u8.length) {
    throw new RangeError("response path out of bounds");
  }
  const dataLen = i32[7];
  if (dataLen < 0) {
    throw new RangeError(`invalid dataLen: ${dataLen}`);
  }
  const start = HEADER_BYTES + pathLen;
  checkCapacity(view, start + dataLen, "response payload");
  const data = u8.slice(start, start + dataLen);
  return { status, data };
}
