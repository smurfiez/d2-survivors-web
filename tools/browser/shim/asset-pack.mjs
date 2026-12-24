// Asset-pack codec for the d2s-asset-pack/1 format.
//
// Pack layout: root `manifest.json` (level 6) +
// `{format, build, totalBytes, files:[{path,size,sha256}]}` sorted by path.
// Data entries live at `/d2/`-relative paths, are sorted, carry a zero
// timestamp and use level 0 (STORE) for binaries and level 6 (DEFLATE, via
// fflate deflateSync/inflateSync) for `.json`.
//
// The ZIP container is written/read with explicit size framing: local file
// headers have flag 0, known compressed/uncompressed sizes and CRC-32, with a
// standard central directory + EOCD at the end. Import reads local headers
// sequentially using the declared sizes instead of scanning for signatures,
// so payloads containing ZIP magic bytes round-trip safely. Every entry is
// verified against manifest.json (which must arrive first) and a new OPFS
// generation is activated only after all entries verify; failures leave the
// old active pointer intact.

import { deflateSync, inflateSync } from "./vendor/fflate.js";
import {
  activate,
  genPath,
  newGeneration,
  readActive,
  readOpfsFile,
  writeOpfsFile,
} from "./opfs.js";

export const PACK_FORMAT = "d2s-asset-pack/1";

const MANIFEST_ENTRY = "manifest.json";
const MANIFEST_SIZE_CAP = 16 * 1024 * 1024;
const EXPORT_CHUNK_SIZE = 256 * 1024;
const MAX_FILENAME_BYTES = 0xffff;
const MAX_ENTRIES = 0xffff;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;

const LOCAL_HEADER_SIG = 0x04034b50;
const CENTRAL_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP_VERSION = 20;
const UTF8_FLAG = 0x0800;
const DATA_DESCRIPTOR_FLAG = 0x0008;
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function asBytes(value, where) {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError(`${where}: file data must be a Uint8Array`);
}

function readU16LE(bytes, off) {
  return bytes[off] | (bytes[off + 1] << 8);
}

function readU32LE(bytes, off) {
  return (
    (bytes[off] |
      (bytes[off + 1] << 8) |
      (bytes[off + 2] << 16) |
      (bytes[off + 3] << 24)) >>>
    0
  );
}

function writeU16LE(bytes, off, value) {
  bytes[off] = value & 0xff;
  bytes[off + 1] = (value >>> 8) & 0xff;
}

function writeU32LE(bytes, off, value) {
  bytes[off] = value & 0xff;
  bytes[off + 1] = (value >>> 8) & 0xff;
  bytes[off + 2] = (value >>> 16) & 0xff;
  bytes[off + 3] = (value >>> 24) & 0xff;
}

// Generous upper bound on deflate output size for a known uncompressed size.
// Used to reject absurd compressed-size headers before buffering payloads.
function maxCompressedSize(uncompressedSize) {
  return uncompressedSize + Math.ceil(uncompressedSize / 8) + 1024;
}

/**
 * Validate a single pack entry / OPFS-relative path.
 * Rejects non-strings, empty paths, leading `/`, `\`, NUL, empty segments,
 * `.` segments and `..` traversal segments. Duplicate detection happens in
 * buildManifest / importPack.
 */
export function validateEntryPath(path) {
  if (typeof path !== "string" || path.length === 0) return false;
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) return false;
  const parts = path.split("/");
  for (const part of parts) {
    if (part === "" || part === "." || part === "..") return false;
  }
  return true;
}

/** Compression level for a pack entry path: 6 for `.json`, 0 otherwise. */
export function classifyCompression(path) {
  return typeof path === "string" && path.toLowerCase().endsWith(".json") ? 6 : 0;
}

/**
 * SHA-256 over the sorted `path\0size\0sha256\n` lines of a manifest.
 * @param {{files: Array<{path:string,size:number,sha256:string}>}} manifest
 * @returns {Promise<string>} lowercase hex digest
 */
export async function manifestHash(manifest) {
  if (!manifest || typeof manifest !== "object" || !Array.isArray(manifest.files)) {
    throw new TypeError("manifestHash: manifest.files must be an array");
  }
  const files = manifest.files.map((file) => {
    if (!file || typeof file !== "object") {
      throw new TypeError("manifestHash: invalid manifest file entry");
    }
    const { path, size, sha256 } = file;
    if (
      typeof path !== "string" ||
      typeof size !== "number" ||
      !Number.isFinite(size) ||
      size < 0 ||
      typeof sha256 !== "string"
    ) {
      throw new TypeError("manifestHash: invalid manifest file entry");
    }
    return { path, size, sha256 };
  });
  files.sort((a, b) => compareStrings(a.path, b.path));
  let text = "";
  for (const file of files) text += `${file.path}\0${file.size}\0${file.sha256}\n`;
  return sha256Hex(encoder.encode(text));
}

/**
 * Build a sorted d2s-asset-pack/1 manifest from a Map of path -> bytes.
 * @param {Map<string, Uint8Array>} files
 * @param {{build: string}} options
 * @returns {Promise<{manifest: object, manifestHash: string}>}
 */
export async function buildManifest(files, options = {}) {
  const { build } = options ?? {};
  if (typeof build !== "string") throw new TypeError("buildManifest: build must be a string");
  if (!files || typeof files.entries !== "function") {
    throw new TypeError("buildManifest: files must be a Map");
  }
  const seen = new Set();
  const entries = [];
  for (const [path, value] of files) {
    if (!validateEntryPath(path)) throw new Error(`buildManifest: invalid path: ${String(path)}`);
    if (path === MANIFEST_ENTRY) throw new Error("buildManifest: manifest.json is a reserved path");
    if (seen.has(path)) throw new Error(`buildManifest: duplicate path: ${path}`);
    seen.add(path);
    const bytes = asBytes(value, "buildManifest");
    entries.push({ path, size: bytes.length, sha256: await sha256Hex(bytes) });
  }
  entries.sort((a, b) => compareStrings(a.path, b.path));
  const totalBytes = entries.reduce((sum, file) => sum + file.size, 0);
  const manifest = { format: PACK_FORMAT, build, totalBytes, files: entries };
  return { manifest, manifestHash: await manifestHash(manifest) };
}

async function walkFiles(dir, prefix, out) {
  const iterable =
    typeof dir.entries === "function"
      ? dir.entries()
      : typeof dir[Symbol.asyncIterator] === "function"
        ? dir
        : null;
  if (!iterable) throw new Error("exportPack: directory handle is not iterable");
  for await (const item of iterable) {
    const name = Array.isArray(item) ? item[0] : null;
    const handle = Array.isArray(item) ? item[1] : item;
    if (typeof name !== "string") throw new Error("exportPack: malformed directory entry");
    const rel = prefix ? `${prefix}/${name}` : name;
    if (handle && handle.kind === "directory") {
      await walkFiles(handle, rel, out);
    } else {
      out.push(rel);
    }
  }
}

function flagsForName(name) {
  return /[^\x00-\x7f]/.test(name) ? UTF8_FLAG : 0;
}

function buildLocalHeader(nameBytes, flags, method, crc, compSize, uncompSize) {
  const header = new Uint8Array(30 + nameBytes.length);
  writeU32LE(header, 0, LOCAL_HEADER_SIG);
  writeU16LE(header, 4, ZIP_VERSION);
  writeU16LE(header, 6, flags);
  writeU16LE(header, 8, method);
  writeU16LE(header, 10, 0); // DOS time = 0
  writeU16LE(header, 12, 0); // DOS date = 0
  writeU32LE(header, 14, crc);
  writeU32LE(header, 18, compSize);
  writeU32LE(header, 22, uncompSize);
  writeU16LE(header, 26, nameBytes.length);
  writeU16LE(header, 28, 0); // extra length
  header.set(nameBytes, 30);
  return header;
}

function writeCentralHeader(out, off, meta) {
  writeU32LE(out, off, CENTRAL_HEADER_SIG);
  writeU16LE(out, off + 4, ZIP_VERSION); // version made by
  writeU16LE(out, off + 6, ZIP_VERSION); // version needed
  writeU16LE(out, off + 8, meta.flags);
  writeU16LE(out, off + 10, meta.method);
  writeU16LE(out, off + 12, 0); // DOS time = 0
  writeU16LE(out, off + 14, 0); // DOS date = 0
  writeU32LE(out, off + 16, meta.crc);
  writeU32LE(out, off + 20, meta.compSize);
  writeU32LE(out, off + 24, meta.uncompSize);
  writeU16LE(out, off + 28, meta.nameBytes.length);
  writeU16LE(out, off + 30, 0); // extra length
  writeU16LE(out, off + 32, 0); // comment length
  writeU16LE(out, off + 34, 0); // disk start
  writeU16LE(out, off + 36, 0); // internal attrs
  writeU32LE(out, off + 38, 0); // external attrs
  writeU32LE(out, off + 42, meta.localOffset);
  out.set(meta.nameBytes, off + 46);
}

function buildEocd(count, cdSize, cdOffset) {
  const eocd = new Uint8Array(22);
  writeU32LE(eocd, 0, EOCD_SIG);
  writeU16LE(eocd, 4, 0); // disk number
  writeU16LE(eocd, 6, 0); // central directory disk
  writeU16LE(eocd, 8, count);
  writeU16LE(eocd, 10, count);
  writeU32LE(eocd, 12, cdSize);
  writeU32LE(eocd, 16, cdOffset);
  writeU16LE(eocd, 20, 0); // comment length
  return eocd;
}

/**
 * Stream the active generation as a d2s-asset-pack/1 zip.
 *
 * Memory stays bounded to one file/chunk at a time: the first pass reads each
 * file once to compute its size/CRC/SHA-256 (never keeping the whole tree in
 * memory), then manifest.json is emitted first and stored binaries stream from
 * the file in EXPORT_CHUNK_SIZE slices (level-6 JSON files are read/deflated
 * one at a time). Deterministic bytes are unchanged.
 *
 * @param {FileSystemDirectoryHandle} root
 * @param {(chunk: Uint8Array) => void | Promise<void>} onChunk
 * @returns {Promise<{manifestHash: string, totalBytes: number}>}
 */
export async function exportPack(root, onChunk) {
  if (typeof onChunk !== "function") throw new TypeError("exportPack: onChunk must be a function");
  const active = await readActive(root);
  if (!active) throw new Error("exportPack: no active generation");

  const genDir = genPath(active.gen);
  let genHandle;
  try {
    const d2 = await root.getDirectoryHandle("d2", { create: false });
    genHandle = await d2.getDirectoryHandle(active.gen, { create: false });
  } catch {
    throw new Error(`exportPack: active generation ${active.gen} is missing`);
  }

  const relPaths = [];
  await walkFiles(genHandle, "", relPaths);
  relPaths.sort(compareStrings);
  if (relPaths.length + 1 > MAX_ENTRIES) throw new Error("exportPack: too many entries");

  // First pass: per-file metadata only (path/size/CRC/SHA-256), one file read
  // at a time; no tree-wide byte map is retained.
  const metaByPath = new Map();
  const manifestFiles = [];
  let totalBytes = 0;
  for (const rel of relPaths) {
    if (!validateEntryPath(rel)) throw new Error(`exportPack: invalid path: ${rel}`);
    if (rel === MANIFEST_ENTRY) {
      throw new Error("exportPack: manifest.json is a reserved path");
    }
    if (metaByPath.has(rel)) throw new Error(`exportPack: duplicate path: ${rel}`);
    const file = await readOpfsFile(root, `${genDir}/${rel}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const size = bytes.length;
    const crc = crc32(bytes);
    const sha256 = await sha256Hex(bytes);
    if (size > 0xffffffff) {
      throw new Error(`exportPack: entry exceeds 32-bit zip size limit: ${rel}`);
    }
    metaByPath.set(rel, { path: rel, size, crc, sha256 });
    manifestFiles.push({ path: rel, size, sha256 });
    totalBytes += size;
  }
  const manifest = {
    format: PACK_FORMAT,
    build: active.build,
    totalBytes,
    files: manifestFiles,
  };
  const hash = await manifestHash(manifest);

  let offset = 0;
  const central = [];

  async function emitChunk(chunk) {
    if (!chunk || chunk.length === 0) return;
    await onChunk(chunk);
    offset += chunk.length;
  }

  function checkEntryLimits(name, compressedSize, uncompressedSize) {
    if (compressedSize > 0xffffffff || uncompressedSize > 0xffffffff) {
      throw new Error(`exportPack: entry exceeds 32-bit zip size limit: ${name}`);
    }
    if (offset > 0xffffffff) throw new Error("exportPack: archive exceeds 32-bit zip offset limit");
  }

  async function emitDeflated(name, bytes, level, crcValue, uncompSize) {
    const payload = deflateSync(bytes, { level });
    checkEntryLimits(name, payload.length, uncompSize);
    const nameBytes = encoder.encode(name);
    if (nameBytes.length > MAX_FILENAME_BYTES) {
      throw new Error(`exportPack: filename too long: ${name}`);
    }
    const flags = flagsForName(name);
    const localOffset = offset;
    await emitChunk(
      buildLocalHeader(nameBytes, flags, 8, crcValue, payload.length, uncompSize),
    );
    for (let off = 0; off < payload.length; off += EXPORT_CHUNK_SIZE) {
      const end = Math.min(off + EXPORT_CHUNK_SIZE, payload.length);
      await emitChunk(payload.subarray(off, end));
    }
    central.push({
      nameBytes,
      flags,
      method: 8,
      crc: crcValue,
      compSize: payload.length,
      uncompSize,
      localOffset,
    });
  }

  async function emitStoredFile(rel, meta) {
    const nameBytes = encoder.encode(rel);
    if (nameBytes.length > MAX_FILENAME_BYTES) {
      throw new Error(`exportPack: filename too long: ${rel}`);
    }
    const flags = flagsForName(rel);
    checkEntryLimits(rel, meta.size, meta.size);
    const localOffset = offset;
    await emitChunk(
      buildLocalHeader(nameBytes, flags, 0, meta.crc, meta.size, meta.size),
    );
    const file = await readOpfsFile(root, `${genDir}/${rel}`);
    if (typeof file.slice === "function") {
      for (let off = 0; off < meta.size; off += EXPORT_CHUNK_SIZE) {
        const end = Math.min(off + EXPORT_CHUNK_SIZE, meta.size);
        const slice = file.slice(off, end);
        const chunk = new Uint8Array(await slice.arrayBuffer());
        if (chunk.length !== end - off) {
          throw new Error(`exportPack: short read for ${rel} at ${off}`);
        }
        await emitChunk(chunk);
      }
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length !== meta.size) {
        throw new Error(`exportPack: file changed during export: ${rel}`);
      }
      for (let off = 0; off < bytes.length; off += EXPORT_CHUNK_SIZE) {
        const end = Math.min(off + EXPORT_CHUNK_SIZE, bytes.length);
        await emitChunk(bytes.subarray(off, end));
      }
    }
    central.push({
      nameBytes,
      flags,
      method: 0,
      crc: meta.crc,
      compSize: meta.size,
      uncompSize: meta.size,
      localOffset,
    });
  }

  // Emit manifest.json first (level 6 like every JSON entry).
  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  await emitDeflated(
    MANIFEST_ENTRY,
    manifestBytes,
    6,
    crc32(manifestBytes),
    manifestBytes.length,
  );

  // Second pass: emit each data file in sorted manifest order.
  for (const fileMeta of manifestFiles) {
    const meta = metaByPath.get(fileMeta.path);
    const level = classifyCompression(fileMeta.path);
    if (level > 0) {
      const file = await readOpfsFile(root, `${genDir}/${fileMeta.path}`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length !== meta.size || crc32(bytes) !== meta.crc) {
        throw new Error(`exportPack: file changed during export: ${fileMeta.path}`);
      }
      await emitDeflated(fileMeta.path, bytes, level, meta.crc, meta.size);
    } else {
      await emitStoredFile(fileMeta.path, meta);
    }
  }

  let centralSize = 0;
  for (const meta of central) centralSize += 46 + meta.nameBytes.length;
  if (centralSize > 0xffffffff) throw new Error("exportPack: central directory too large");
  if (offset > 0xffffffff) throw new Error("exportPack: archive exceeds 32-bit zip offset limit");
  const cdOffset = offset;
  const cdBytes = new Uint8Array(centralSize);
  let pos = 0;
  for (const meta of central) {
    writeCentralHeader(cdBytes, pos, meta);
    pos += 46 + meta.nameBytes.length;
  }
  await emitChunk(cdBytes);
  await emitChunk(buildEocd(central.length, centralSize, cdOffset));

  return { manifestHash: hash, totalBytes: manifest.totalBytes };
}

// --- Streaming, size-aware ZIP reader -------------------------------------

class PackStream {
  constructor(reader) {
    this.reader = reader;
    this.buf = new Uint8Array(0);
    this.eof = false;
  }

  async pull() {
    for (;;) {
      const { value, done } = await this.reader.read();
      if (done) {
        this.eof = true;
        return false;
      }
      let chunk;
      if (value instanceof Uint8Array) chunk = value;
      else if (value instanceof ArrayBuffer) chunk = new Uint8Array(value);
      else if (ArrayBuffer.isView(value)) {
        chunk = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      } else {
        throw new TypeError("importPack: stream chunks must be Uint8Array");
      }
      if (chunk.length === 0) continue;
      this.buf = chunk;
      return true;
    }
  }

  async readExact(n) {
    if (n === 0) return new Uint8Array(0);
    const out = new Uint8Array(n);
    let off = 0;
    while (off < n) {
      if (this.buf.length === 0) {
        if (!(await this.pull())) throw new Error("importPack: truncated zip stream");
        continue;
      }
      const take = Math.min(this.buf.length, n - off);
      out.set(this.buf.subarray(0, take), off);
      off += take;
      this.buf = take === this.buf.length ? new Uint8Array(0) : this.buf.subarray(take);
    }
    return out;
  }

  async ensureEof() {
    if (this.buf.length > 0) throw new Error("importPack: trailing data after end of zip");
    while (!this.eof) {
      const got = await this.pull();
      if (got && this.buf.length > 0) throw new Error("importPack: trailing data after end of zip");
    }
  }
}

async function readLocalHeader(bs) {
  const fixed = await bs.readExact(26);
  return {
    version: readU16LE(fixed, 0),
    flags: readU16LE(fixed, 2),
    method: readU16LE(fixed, 4),
    time: readU16LE(fixed, 6),
    date: readU16LE(fixed, 8),
    crc: readU32LE(fixed, 10),
    compSize: readU32LE(fixed, 14),
    uncompSize: readU32LE(fixed, 18),
    nameLen: readU16LE(fixed, 22),
    extraLen: readU16LE(fixed, 24),
  };
}

function decodeEntryBytes(header, compBytes, name) {
  let bytes;
  if (header.method === 0) {
    if (header.compSize !== header.uncompSize) {
      throw new Error(`importPack: size mismatch for ${name}: stored entry sizes differ`);
    }
    bytes = compBytes;
  } else {
    try {
      bytes = inflateSync(compBytes);
    } catch {
      throw new Error(`importPack: invalid deflate data for ${name}`);
    }
  }
  if (bytes.length !== header.uncompSize) {
    throw new Error(
      `importPack: size mismatch for ${name}: expected ${header.uncompSize}, got ${bytes.length}`,
    );
  }
  if (crc32(bytes) !== header.crc) {
    throw new Error(`importPack: crc32 mismatch for ${name}`);
  }
  return bytes;
}

async function consumeCentralDirectory(bs, firstSig, entryCount) {
  let sig = firstSig;
  let count = 0;
  for (;;) {
    if (sig === CENTRAL_HEADER_SIG) {
      const fixed = await bs.readExact(42);
      const nameLen = readU16LE(fixed, 24);
      const extraLen = readU16LE(fixed, 26);
      const commentLen = readU16LE(fixed, 28);
      if (nameLen > 0) await bs.readExact(nameLen);
      if (extraLen > 0) await bs.readExact(extraLen);
      if (commentLen > 0) await bs.readExact(commentLen);
      count++;
      sig = readU32LE(await bs.readExact(4), 0);
      continue;
    }
    if (sig === EOCD_SIG) {
      const rest = await bs.readExact(18);
      const diskEntries = readU16LE(rest, 4);
      const totalEntries = readU16LE(rest, 6);
      const commentLen = readU16LE(rest, 16);
      if (diskEntries !== count || totalEntries !== count || count !== entryCount) {
        throw new Error("importPack: central directory entry count mismatch");
      }
      if (commentLen > 0) await bs.readExact(commentLen);
      await bs.ensureEof();
      return;
    }
    throw new Error("importPack: invalid central directory signature");
  }
}

function validateImportManifest(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("importPack: invalid manifest.json");
  }
  if (obj.format !== PACK_FORMAT) {
    throw new Error(`importPack: unsupported pack format: ${String(obj.format)}`);
  }
  if (typeof obj.build !== "string") throw new Error("importPack: manifest build must be a string");
  if (
    typeof obj.totalBytes !== "number" ||
    !Number.isSafeInteger(obj.totalBytes) ||
    obj.totalBytes < 0
  ) {
    throw new Error("importPack: invalid manifest totalBytes");
  }
  if (!Array.isArray(obj.files)) throw new Error("importPack: manifest files must be an array");

  const byPath = new Map();
  const files = [];
  let sum = 0;
  for (const raw of obj.files) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("importPack: invalid manifest file entry");
    }
    const { path, size, sha256 } = raw;
    if (!validateEntryPath(path)) {
      throw new Error(
        `importPack: manifest invalid entry path (traversal rejected): ${JSON.stringify(path)}`,
      );
    }
    if (path === MANIFEST_ENTRY) {
      throw new Error("importPack: manifest cannot list manifest.json as a data file");
    }
    if (byPath.has(path)) throw new Error(`importPack: duplicate path in manifest: ${path}`);
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 0) {
      throw new Error(`importPack: invalid size for ${path}`);
    }
    if (typeof sha256 !== "string" || !SHA256_RE.test(sha256)) {
      throw new Error(`importPack: invalid sha256 for ${path}`);
    }
    const entry = { path, size, sha256: sha256.toLowerCase() };
    byPath.set(path, entry);
    files.push(entry);
    sum += size;
    if (!Number.isSafeInteger(sum)) throw new Error("importPack: manifest totalBytes overflow");
  }
  if (sum !== obj.totalBytes) {
    throw new Error(
      `importPack: manifest totalBytes mismatch: declared ${obj.totalBytes}, sum is ${sum}`,
    );
  }
  return {
    manifest: { format: PACK_FORMAT, build: obj.build, totalBytes: obj.totalBytes, files },
    byPath,
  };
}

/**
 * Stream a d2s-asset-pack/1 zip into a fresh OPFS generation and activate it
 * only after every entry has been verified against manifest.json.
 * @param {ReadableStream<Uint8Array>} stream
 * @param {FileSystemDirectoryHandle} root
 * @param {(progress: {bytes: number, total: number}) => void | Promise<void>} [onProgress]
 * @returns {Promise<{manifestHash: string}>}
 */
export async function importPack(stream, root, onProgress) {
  if (!stream || typeof stream.getReader !== "function") {
    throw new TypeError("importPack: stream must be a ReadableStream");
  }
  if (onProgress != null && typeof onProgress !== "function") {
    throw new TypeError("importPack: onProgress must be a function");
  }
  const progress = typeof onProgress === "function" ? onProgress : null;
  const reader = stream.getReader();
  const bs = new PackStream(reader);

  let gen = null;
  let activated = false;
  let manifestReady = false;
  let expectedFiles = null;
  let manifestHashValue = null;
  let build = null;
  let totalBytes = 0;
  let verifiedBytes = 0;
  let lastReported = -1;
  let entryCount = 0;

  const seenEntries = new Set();
  const seenDataPaths = new Set();

  async function report(bytes) {
    if (!progress) return;
    if (bytes === lastReported) return;
    lastReported = bytes;
    await progress({ bytes, total: totalBytes });
  }

  try {
    for (;;) {
      let sig;
      try {
        sig = readU32LE(await bs.readExact(4), 0);
      } catch (err) {
        if (entryCount === 0) throw new Error("importPack: missing manifest.json");
        throw err;
      }

      if (sig === CENTRAL_HEADER_SIG || sig === EOCD_SIG) {
        await consumeCentralDirectory(bs, sig, entryCount);
        break;
      }
      if (sig !== LOCAL_HEADER_SIG) {
        if (entryCount === 0) {
          throw new Error("importPack: missing manifest.json (invalid first local header)");
        }
        throw new Error("importPack: invalid local file header signature");
      }

      const header = await readLocalHeader(bs);
      if (header.flags & DATA_DESCRIPTOR_FLAG) {
        throw new Error("importPack: data descriptor entries are not supported");
      }
      if (header.flags & ~UTF8_FLAG) {
        throw new Error(`importPack: unsupported zip flags: 0x${header.flags.toString(16)}`);
      }
      if (header.method !== 0 && header.method !== 8) {
        throw new Error(`importPack: unsupported compression method: ${header.method}`);
      }
      if (header.compSize === 0xffffffff || header.uncompSize === 0xffffffff) {
        throw new Error("importPack: zip64 entries are not supported");
      }

      const nameBytes = await bs.readExact(header.nameLen);
      if (header.extraLen > 0) await bs.readExact(header.extraLen);
      const name = decoder.decode(nameBytes);

      if (entryCount === 0 && name !== MANIFEST_ENTRY) {
        throw new Error(
          `importPack: manifest.json must be the first entry (got ${JSON.stringify(name)})`,
        );
      }
      if (!validateEntryPath(name)) {
        throw new Error(
          `importPack: invalid entry path (traversal rejected): ${JSON.stringify(name)}`,
        );
      }
      if (seenEntries.has(name)) throw new Error(`importPack: duplicate entry: ${name}`);
      seenEntries.add(name);
      entryCount++;

      if (entryCount === 1) {
        if (header.uncompSize > MANIFEST_SIZE_CAP) {
          throw new Error("importPack: manifest.json exceeds size cap");
        }
        if (header.method === 0) {
          if (header.compSize !== header.uncompSize) {
            throw new Error("importPack: invalid manifest.json size");
          }
        } else if (header.compSize > maxCompressedSize(header.uncompSize)) {
          throw new Error("importPack: manifest.json compressed size exceeds bound");
        }
        const compBytes = await bs.readExact(header.compSize);
        const bytes = decodeEntryBytes(header, compBytes, MANIFEST_ENTRY);
        let obj;
        try {
          obj = JSON.parse(decoder.decode(bytes));
        } catch {
          throw new Error("importPack: invalid manifest.json");
        }
        const validated = validateImportManifest(obj);
        expectedFiles = validated.byPath;
        build = validated.manifest.build;
        totalBytes = validated.manifest.totalBytes;
        manifestHashValue = await manifestHash(validated.manifest);
        gen = await newGeneration(root, { build, manifestHash: manifestHashValue });
        manifestReady = true;
        await report(0);
        continue;
      }

      if (!manifestReady) throw new Error("importPack: data entry before manifest.json");
      const spec = expectedFiles.get(name);
      if (!spec) throw new Error(`importPack: extra entry not in manifest: ${name}`);
      if (header.uncompSize !== spec.size) {
        throw new Error(
          `importPack: size mismatch for ${name}: expected ${spec.size}, header says ${header.uncompSize}`,
        );
      }
      if (header.method === 0) {
        if (header.compSize !== header.uncompSize) {
          throw new Error(`importPack: size mismatch for ${name}: stored entry sizes differ`);
        }
      } else if (header.compSize > maxCompressedSize(spec.size)) {
        throw new Error(`importPack: size mismatch for ${name}: compressed size exceeds bound`);
      }
      const compBytes = await bs.readExact(header.compSize);
      const bytes = decodeEntryBytes(header, compBytes, name);
      const actualHash = await sha256Hex(bytes);
      if (actualHash !== spec.sha256) {
        throw new Error(`importPack: sha256 mismatch for ${name}`);
      }
      await writeOpfsFile(root, `${genPath(gen)}/${name}`, bytes);
      seenDataPaths.add(name);
      verifiedBytes += bytes.length;
      await report(verifiedBytes);
    }

    if (!manifestReady) throw new Error("importPack: missing manifest.json");
    for (const path of expectedFiles.keys()) {
      if (!seenDataPaths.has(path)) throw new Error(`importPack: missing entry: ${path}`);
    }
    await report(totalBytes);
    await activate(root, { gen, build, manifestHash: manifestHashValue });
    activated = true;
    return { manifestHash: manifestHashValue };
  } catch (err) {
    if (gen && !activated) {
      try {
        const d2 = await root.getDirectoryHandle("d2", { create: false });
        await d2.removeEntry(gen, { recursive: true });
      } catch {
        // Best-effort cleanup of the unactivated generation.
      }
    }
    throw err;
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Reader may already be closed/errored.
    }
  }
}
