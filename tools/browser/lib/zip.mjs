// Minimal zip reader/writer for browser tooling.
// readZip: stored (0) + deflate (8) via DecompressionStream("deflate-raw").
// writeZip: stored entries only (dev/fixtures).

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError("zip: expected a Uint8Array");
}

function findEndOfCentralDirectory(view) {
  const len = view.byteLength;
  const min = Math.max(0, len - 22 - 0xffff);
  for (let off = len - 22; off >= min; off--) {
    if (view.getUint32(off, true) === EOCD_SIG) return off;
  }
  return -1;
}

async function inflateRaw(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = (async () => {
    await writer.write(bytes);
    await writer.close();
  })();
  const chunks = [];
  let total = 0;
  const reader = ds.readable.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<Array<{ name: string, data: Uint8Array }>>}
 */
export async function readZip(bytes) {
  const input = toBytes(bytes);
  if (input.byteLength < 22) throw new Error("readZip: not a zip file (too short)");
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) throw new Error("readZip: end of central directory not found");

  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entriesTotal = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (entriesOnDisk === 0xffff || entriesTotal === 0xffff || cdOffset === 0xffffffff) {
    throw new Error("readZip: zip64 archives are not supported");
  }
  if (cdOffset + cdSize > input.byteLength) throw new Error("readZip: central directory out of bounds");

  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < entriesTotal; i++) {
    if (pos + 46 > input.byteLength) throw new Error("readZip: truncated central directory entry");
    if (view.getUint32(pos, true) !== CENTRAL_SIG) throw new Error("readZip: bad central directory signature");
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > input.byteLength) throw new Error("readZip: truncated central directory name");
    if (flags & 0x1) throw new Error("readZip: encrypted entries are not supported");
    const name = utf8Decoder.decode(input.subarray(nameStart, nameEnd));
    pos = nameEnd + extraLen + commentLen;

    if (localOffset + 30 > input.byteLength) throw new Error(`readZip: truncated local header for ${name}`);
    if (view.getUint32(localOffset, true) !== LOCAL_SIG) throw new Error(`readZip: bad local header for ${name}`);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > input.byteLength) throw new Error(`readZip: data out of bounds for ${name}`);
    const raw = input.subarray(dataStart, dataEnd);

    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`readZip: unsupported compression method ${method} for ${name}`);

    entries.push({ name, data });
  }
  return entries;
}

/**
 * @param {Array<{ name: string, data: Uint8Array | ArrayBuffer | string }>} entries
 * @returns {Uint8Array}
 */
export function writeZip(entries) {
  if (!Array.isArray(entries)) throw new TypeError("writeZip: entries must be an array");
  const prepared = entries.map((entry) => {
    if (!entry || typeof entry.name !== "string" || !entry.name) throw new TypeError("writeZip: entry name is required");
    const nameBytes = utf8Encoder.encode(entry.name);
    const data = typeof entry.data === "string" ? utf8Encoder.encode(entry.data) : toBytes(entry.data);
    return { nameBytes, data, crc: crc32(data) };
  });

  let size = 22;
  for (const e of prepared) size += 30 + e.nameBytes.length + e.data.length + 46 + e.nameBytes.length;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let pos = 0;
  const offsets = [];

  // Local headers + file data. DOS date 1980-01-01, time 00:00:00.
  for (const e of prepared) {
    offsets.push(pos);
    view.setUint32(pos, LOCAL_SIG, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 0x0800, true); // UTF-8 names
    view.setUint16(pos + 8, 0, true); // stored
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, 0x0021, true);
    view.setUint32(pos + 14, e.crc, true);
    view.setUint32(pos + 18, e.data.length, true);
    view.setUint32(pos + 22, e.data.length, true);
    view.setUint16(pos + 26, e.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    pos += 30;
    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;
    out.set(e.data, pos);
    pos += e.data.length;
  }

  const cdOffset = pos;
  for (let i = 0; i < prepared.length; i++) {
    const e = prepared[i];
    view.setUint32(pos, CENTRAL_SIG, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, 0x0800, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, 0, true);
    view.setUint16(pos + 14, 0x0021, true);
    view.setUint32(pos + 16, e.crc, true);
    view.setUint32(pos + 20, e.data.length, true);
    view.setUint32(pos + 24, e.data.length, true);
    view.setUint16(pos + 28, e.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, offsets[i], true);
    pos += 46;
    out.set(e.nameBytes, pos);
    pos += e.nameBytes.length;
  }

  view.setUint32(pos, EOCD_SIG, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, prepared.length, true);
  view.setUint16(pos + 10, prepared.length, true);
  view.setUint32(pos + 12, pos - cdOffset, true);
  view.setUint32(pos + 16, cdOffset, true);
  view.setUint16(pos + 20, 0, true);
  pos += 22;
  if (pos !== size) throw new Error("writeZip: size accounting mismatch");
  return out;
}
