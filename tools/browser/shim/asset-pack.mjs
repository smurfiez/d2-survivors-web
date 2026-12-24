// Asset-pack codec for the d2s-asset-pack/1 format.
//
// Pack layout: root `manifest.json` (level 6) +
// `{format, build, totalBytes, files:[{path,size,sha256}]}` sorted by path.
// Data entries live at `/d2/`-relative paths, are sorted, carry a fixed
// timestamp and use level 0 (STORE) for binaries and level 6 (DEFLATE) for
// `.json`. Importing streams through fflate's `Unzip`, verifies every entry
// against the manifest (arrived first) and only then activates a new OPFS
// generation; failures leave the old active pointer intact.

import {
  Unzip,
  UnzipInflate,
  Zip,
  ZipDeflate,
  ZipPassThrough,
} from "./vendor/fflate.js";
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
const SHA256_RE = /^[0-9a-fA-F]{64}$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// fflate rejects epoch 0 for ZIP headers (DOS dates start at 1980), so hand it
// a valid constant date and zero the DOS date/time fields in the emitted
// headers/central directory. That yields the required deterministic mtime 0.
const FIXED_ZIP_MTIME = new Date(1980, 0, 1, 0, 0, 0).getTime();

const LOCAL_HEADER_SIG = 0x04034b50;
const CENTRAL_HEADER_SIG = 0x02014b50;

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

function asBytes(value, where) {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError(`${where}: file data must be a Uint8Array`);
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

function readU16LE(bytes, off) {
  return bytes[off] | (bytes[off + 1] << 8);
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

function patchCentralTimestamps(chunk) {
  let off = 0;
  while (off + 46 <= chunk.length && readU32LE(chunk, off) === CENTRAL_HEADER_SIG) {
    chunk.fill(0, off + 12, off + 16);
    const nameLen = readU16LE(chunk, off + 28);
    const extraLen = readU16LE(chunk, off + 30);
    const commentLen = readU16LE(chunk, off + 32);
    off += 46 + nameLen + extraLen + commentLen;
  }
}

/**
 * Stream the active generation as a d2s-asset-pack/1 zip.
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

  const fileMap = new Map();
  for (const rel of relPaths) {
    const file = await readOpfsFile(root, `${genDir}/${rel}`);
    fileMap.set(rel, new Uint8Array(await file.arrayBuffer()));
  }

  const { manifest, manifestHash: hash } = await buildManifest(fileMap, { build: active.build });

  let zipError = null;
  let expectLocalHeader = false;
  const pending = [];
  const zip = new Zip((err, data, final) => {
    if (err) {
      if (!zipError) zipError = err;
      return;
    }
    if (!data || data.length === 0) return;
    if (final) {
      patchCentralTimestamps(data);
    } else if (expectLocalHeader) {
      expectLocalHeader = false;
      if (data.length >= 30 && readU32LE(data, 0) === LOCAL_HEADER_SIG) {
        data.fill(0, 10, 14);
      }
    }
    pending.push(data);
  });

  async function flush() {
    if (zipError) throw zipError;
    while (pending.length > 0) {
      const chunk = pending.shift();
      await onChunk(chunk);
      if (zipError) throw zipError;
    }
  }

  async function addEntry(name, bytes, level) {
    const stream = level > 0 ? new ZipDeflate(name, { level }) : new ZipPassThrough(name);
    stream.mtime = FIXED_ZIP_MTIME;
    stream.os = 0;
    stream.attrs = 0;
    expectLocalHeader = true;
    zip.add(stream);
    if (zipError) throw zipError;
    if (bytes.length === 0) {
      stream.push(bytes, true);
      await flush();
      return;
    }
    for (let off = 0; off < bytes.length; off += EXPORT_CHUNK_SIZE) {
      const end = Math.min(off + EXPORT_CHUNK_SIZE, bytes.length);
      stream.push(bytes.subarray(off, end), end === bytes.length);
      await flush();
    }
  }

  const manifestBytes = encoder.encode(JSON.stringify(manifest));
  await addEntry(MANIFEST_ENTRY, manifestBytes, 6);
  for (const file of manifest.files) {
    await addEntry(file.path, fileMap.get(file.path), classifyCompression(file.path));
  }
  zip.end();
  await flush();

  return { manifestHash: hash, totalBytes: manifest.totalBytes };
}

function concatChunks(chunks) {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const chunk of chunks) {
    out.set(chunk, off);
    off += chunk.length;
  }
  return out;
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

  let gen = null;
  let activated = false;
  let manifestReady = false;
  let expectedFiles = null;
  let manifestHashValue = null;
  let build = null;
  let totalBytes = 0;
  let receivedBytes = 0;
  let verifiedBytes = 0;
  let lastReported = -1;
  let entryError = null;
  let manifestSeen = false;

  const seenEntries = new Set();
  const seenDataPaths = new Set();
  const queue = [];

  async function report(bytes) {
    if (!progress) return;
    if (bytes === lastReported) return;
    lastReported = bytes;
    await progress({ bytes, total: totalBytes });
  }

  async function processEntry(entry) {
    if (entryError) throw entryError;
    const bytes = concatChunks(entry.chunks);
    if (entry.manifest) {
      if (manifestReady) throw new Error("importPack: duplicate manifest.json");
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
      return;
    }
    if (!manifestReady) throw new Error("importPack: data entry before manifest.json");
    const spec = expectedFiles.get(entry.name);
    if (!spec) throw new Error(`importPack: extra entry not in manifest: ${entry.name}`);
    if (entry.size !== spec.size) {
      throw new Error(
        `importPack: size mismatch for ${entry.name}: expected ${spec.size}, got ${entry.size}`,
      );
    }
    const actualHash = await sha256Hex(bytes);
    if (actualHash !== spec.sha256) {
      throw new Error(`importPack: sha256 mismatch for ${entry.name}`);
    }
    await writeOpfsFile(root, `${genPath(gen)}/${entry.name}`, bytes);
    seenDataPaths.add(entry.name);
    verifiedBytes += bytes.length;
    await report(verifiedBytes);
  }

  async function drain() {
    if (entryError) throw entryError;
    while (queue.length > 0 && queue[0].done) {
      const entry = queue.shift();
      await processEntry(entry);
    }
    if (entryError) throw entryError;
  }

  async function pushChunk(chunk, final) {
    try {
      unzip.push(chunk, final);
    } catch (err) {
      if (!entryError) entryError = err;
    }
    if (entryError) throw entryError;
    await drain();
    if (manifestReady && receivedBytes !== lastReported) await report(receivedBytes);
  }

  const unzip = new Unzip((file) => {
    if (entryError) throw entryError;
    const name = file.name;
    if (!manifestSeen) {
      if (name !== MANIFEST_ENTRY) {
        throw new Error(
          `importPack: manifest.json must be the first entry (got ${JSON.stringify(name)})`,
        );
      }
      manifestSeen = true;
    }
    if (!validateEntryPath(name)) {
      throw new Error(`importPack: invalid entry path (traversal rejected): ${JSON.stringify(name)}`);
    }
    if (seenEntries.has(name)) throw new Error(`importPack: duplicate entry: ${name}`);
    seenEntries.add(name);

    const entry = {
      name,
      chunks: [],
      size: 0,
      done: false,
      expected: null,
      manifest: name === MANIFEST_ENTRY,
    };
    if (manifestReady && !entry.manifest) {
      const spec = expectedFiles.get(name);
      if (!spec) throw new Error(`importPack: extra entry not in manifest: ${name}`);
      entry.expected = spec;
    }
    queue.push(entry);

    file.ondata = (err, dat, final) => {
      if (err) {
        if (!entryError) {
          entryError = err instanceof Error ? err : new Error(String(err?.message ?? err));
        }
        return;
      }
      if (entryError) return;
      if (dat && dat.length > 0) {
        if (entry.manifest) {
          if (entry.size + dat.length > MANIFEST_SIZE_CAP) {
            entryError = new Error("importPack: manifest.json exceeds size cap");
            return;
          }
        } else {
          if (entry.expected && entry.size + dat.length > entry.expected.size) {
            entryError = new Error(
              `importPack: size mismatch for ${entry.name}: exceeds expected ${entry.expected.size} bytes`,
            );
            return;
          }
          receivedBytes += dat.length;
        }
        entry.chunks.push(dat.slice());
        entry.size += dat.length;
      }
      if (final) entry.done = true;
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      let chunk;
      if (value instanceof Uint8Array) chunk = value;
      else if (value instanceof ArrayBuffer) chunk = new Uint8Array(value);
      else if (ArrayBuffer.isView(value)) {
        chunk = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      } else {
        throw new TypeError("importPack: stream chunks must be Uint8Array");
      }
      if (chunk.length === 0) continue;
      await pushChunk(chunk, false);
    }
    await pushChunk(new Uint8Array(0), true);
    if (queue.length > 0) throw new Error("importPack: truncated zip entry");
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
