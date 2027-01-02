// OPFS helpers for the /d2 tree: path mapping, generations, active pointer, file access.
//
// Layout: d2/active.json = {build, manifestHash, gen, at} is the active pointer
// and d2/g-<ts>/ holds the data files of a generation. The pointer is always
// written LAST (activation) so a half-written generation is never active;
// activate() then deletes every other g-* generation. Failed runs leave the
// previous active pointer untouched.

export const MANIFEST_PATH = "d2/active.json";

const TRANSIENT_OPFS_ERRORS = new Set([
  "NotReadableError",
  "NoModificationAllowedError",
  "InvalidStateError",
  "AbortError",
]);
const DEFAULT_OPFS_RETRY_DELAYS_MS = [50, 100, 200];
const MAX_OPFS_ATTEMPTS = 4;

function opfsErrorName(err) {
  return typeof err?.name === "string" && err.name ? err.name : "Error";
}

function isTransientOpfsError(err) {
  return TRANSIENT_OPFS_ERRORS.has(opfsErrorName(err));
}

function retryDelays(options) {
  const delays = options?.delaysMs;
  return Array.isArray(delays) ? delays : DEFAULT_OPFS_RETRY_DELAYS_MS;
}

function wait(ms) {
  if (!(ms > 0)) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retryTransientOpfs(operation, options) {
  const delays = retryDelays(options);
  let lastError;
  for (let attempt = 0; attempt < MAX_OPFS_ATTEMPTS; attempt++) {
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (!isTransientOpfsError(err) || attempt === MAX_OPFS_ATTEMPTS - 1) throw err;
      await wait(delays[attempt] ?? 0);
    }
  }
  throw lastError;
}

const TYPES = {
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".gz": "application/gzip",
  ".zip": "application/zip",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
};

export function contentTypeFor(path) {
  const clean = String(path).split(/[?#]/, 1)[0];
  const dot = clean.lastIndexOf(".");
  const slash = clean.lastIndexOf("/");
  const ext = dot > slash ? clean.slice(dot).toLowerCase() : "";
  return TYPES[ext] ?? "application/octet-stream";
}

/**
 * Map a /d2 URL path into a path relative to a generation directory:
 * "/d2/items.json" -> "items.json". Throws on paths outside /d2 or containing
 * traversal/NUL/backslash.
 */
export function d2OpfsPath(urlPath) {
  if (typeof urlPath !== "string") throw new TypeError("d2OpfsPath: urlPath must be a string");
  const raw = urlPath.split(/[?#]/, 1)[0];
  if (!raw.startsWith("/d2/")) throw new Error(`d2OpfsPath: not a /d2 path: ${urlPath}`);
  let rest;
  try {
    rest = decodeURIComponent(raw.slice("/d2/".length));
  } catch {
    throw new Error(`d2OpfsPath: invalid encoding: ${urlPath}`);
  }
  if (!rest || rest.includes("\0") || rest.includes("\\")) {
    throw new Error(`d2OpfsPath: invalid path: ${urlPath}`);
  }
  const parts = rest.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`d2OpfsPath: path traversal rejected: ${urlPath}`);
  }
  return parts.join("/");
}

// Generation directory names look like g-<timestamp> (safe single segment).
const GEN_RE = /^g-[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/;

/** Validate a generation name and return its OPFS directory path ("d2/<gen>"). */
export function genPath(gen) {
  if (typeof gen !== "string" || !GEN_RE.test(gen)) {
    throw new Error(`opfs: invalid generation: ${gen}`);
  }
  return `d2/${gen}`;
}

function validateRelPath(relPath) {
  if (
    typeof relPath !== "string" ||
    !relPath ||
    relPath.includes("\0") ||
    relPath.includes("\\") ||
    relPath.startsWith("/")
  ) {
    throw new Error(`opfs: invalid path: ${relPath}`);
  }
  const parts = relPath.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`opfs: path traversal rejected: ${relPath}`);
  }
  return parts;
}

async function dirHandleFor(root, parts, create) {
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}

/** Get a File for a relative OPFS path; throws NotFoundError when absent. */
export async function readOpfsFile(root, relPath) {
  const parts = validateRelPath(relPath);
  const dir = await dirHandleFor(root, parts.slice(0, -1), false);
  const handle = await dir.getFileHandle(parts.at(-1));
  return handle.getFile();
}

function inputBytes(data) {
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError("opfs: unsupported data type for sync write");
}

/**
 * Write a file at a relative OPFS path, creating parent directories.
 * In a dedicated worker (Safari pre-26) the file handle exposes
 * createSyncAccessHandle(): prefer it, writing bytes at offset 0 and truncating
 * to the new length. Otherwise use createWritable().
 */
export async function writeOpfsFile(root, relPath, data, options = {}) {
  const parts = validateRelPath(relPath);
  await retryTransientOpfs(async () => {
    const dir = await dirHandleFor(root, parts.slice(0, -1), true);
    const handle = await dir.getFileHandle(parts.at(-1), { create: true });
    if (typeof handle.createSyncAccessHandle === "function") {
      const bytes = inputBytes(data);
      const access = await handle.createSyncAccessHandle();
      try {
        let written = 0;
        while (written < bytes.length) {
          const chunk = written === 0 ? bytes : bytes.subarray(written);
          const n = access.write(chunk, { at: written });
          if (!(n > 0)) throw new Error(`opfs: short write: ${relPath}`);
          written += n;
        }
        access.truncate(bytes.length);
        if (typeof access.flush === "function") access.flush();
      } finally {
        access.close();
      }
      return;
    }
    const writable = await handle.createWritable();
    try {
      await writable.write(data);
      await writable.close();
    } catch (err) {
      try {
        await writable.abort();
      } catch {
        // The writable may already be closed or errored; the original failure wins.
      }
      throw err;
    }
  }, options);
}

function validateParts(value) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out = {};
  for (const [name, fingerprint] of Object.entries(value)) {
    if (typeof name !== "string" || !name || typeof fingerprint !== "string" || !fingerprint) return null;
    out[name] = fingerprint;
  }
  return out;
}

function validateActive(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { build, manifestHash, gen, at, extractor, parts } = value;
  if (typeof gen !== "string" || !GEN_RE.test(gen)) return null;
  if (typeof build !== "string") return null;
  if (typeof manifestHash !== "string") return null;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  if (extractor !== undefined && (typeof extractor !== "string" || !extractor)) return null;
  const cleanParts = validateParts(parts);
  if (cleanParts === null) return null;
  return {
    build,
    manifestHash,
    gen,
    at,
    ...(extractor !== undefined ? { extractor } : {}),
    ...(cleanParts !== undefined ? { parts: cleanParts } : {}),
  };
}

/**
 * Read the active generation pointer (d2/active.json), retrying transient
 * lock/read failures. Returns { active, reason, errorName } where reason is
 * "ok", "missing", "invalid" or "read-error". NotFoundError and malformed
 * JSON/schema are not retried.
 */
export async function readActiveDetailed(root, options = {}) {
  const delays = retryDelays(options);
  let lastErrorName = null;
  for (let attempt = 0; attempt < MAX_OPFS_ATTEMPTS; attempt++) {
    try {
      const file = await readOpfsFile(root, MANIFEST_PATH);
      const active = validateActive(JSON.parse(await file.text()));
      return active
        ? { active, reason: "ok", errorName: null }
        : { active: null, reason: "invalid", errorName: null };
    } catch (err) {
      const name = opfsErrorName(err);
      if (name === "NotFoundError") return { active: null, reason: "missing", errorName: null };
      if (name === "SyntaxError" || err instanceof SyntaxError) {
        return { active: null, reason: "invalid", errorName: null };
      }
      lastErrorName = name;
      if (attempt === MAX_OPFS_ATTEMPTS - 1) {
        return { active: null, reason: "read-error", errorName: lastErrorName };
      }
      await wait(delays[attempt] ?? 0);
    }
  }
  return { active: null, reason: "read-error", errorName: lastErrorName };
}

/**
 * Read the active generation pointer (d2/active.json).
 * Returns {build, manifestHash, gen, at} or null when absent/invalid, including
 * pointers whose gen is not a safe g-<...> directory name.
 */
export async function readActive(root, options = {}) {
  return (await readActiveDetailed(root, options)).active;
}

/** Alias: the manifest is the active generation pointer. */
export async function readManifest(root, options = {}) {
  return readActive(root, options);
}

/**
 * Create an empty generation directory d2/g-<ts> and return its name ("g-<ts>").
 * Write the generation's files under genPath(gen), then call activate() LAST.
 * @param {FileSystemDirectoryHandle} root
 * @param {{ build?: string, manifestHash?: string }} [meta]
 * @returns {Promise<string>} gen name
 */
export async function newGeneration(root, meta = {}) {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    throw new TypeError("newGeneration: meta must be an object");
  }
  if (meta.build !== undefined && typeof meta.build !== "string") {
    throw new TypeError("newGeneration: build must be a string");
  }
  if (meta.manifestHash !== undefined && typeof meta.manifestHash !== "string") {
    throw new TypeError("newGeneration: manifestHash must be a string");
  }
  const d2 = await root.getDirectoryHandle("d2", { create: true });
  let ts = Date.now();
  for (;;) {
    const gen = `g-${ts}`;
    let exists = false;
    try {
      await d2.getDirectoryHandle(gen, { create: false });
      exists = true;
    } catch {
      exists = false;
    }
    if (!exists) {
      await d2.getDirectoryHandle(gen, { create: true });
      return gen;
    }
    ts++;
  }
}

async function listDirNames(dir) {
  const names = [];
  if (typeof dir.entries === "function") {
    for await (const [name] of dir.entries()) names.push(name);
  } else if (typeof dir.keys === "function") {
    for await (const name of dir.keys()) names.push(name);
  } else if (typeof dir[Symbol.asyncIterator] === "function") {
    for await (const [name] of dir) names.push(name);
  }
  return names;
}

/**
 * Remove every non-active `d2/g-*` generation directory (leaked staging
 * generations from cancelled/aborted imports). The active generation is never
 * touched; a missing d2 dir is a no-op. Returns the removed generation names.
 * @param {FileSystemDirectoryHandle} root
 * @param {string|null} [keepGen] active generation name (defaults to readActive)
 * @returns {Promise<string[]>}
 */
export async function sweepOrphanGenerations(root, keepGen = null) {
  let keep = typeof keepGen === "string" ? keepGen : null;
  if (!keep) {
    const active = await readActive(root);
    keep = active?.gen ?? null;
  }
  let d2;
  try {
    d2 = await root.getDirectoryHandle("d2", { create: false });
  } catch {
    return [];
  }
  let names;
  try {
    names = await listDirNames(d2);
  } catch {
    return [];
  }
  const removed = [];
  for (const name of names) {
    if (name === keep || !name.startsWith("g-") || !GEN_RE.test(name)) continue;
    try {
      await d2.removeEntry(name, { recursive: true });
      removed.push(name);
    } catch {
      // Cleanup is best-effort; the active pointer is unaffected.
    }
  }
  return removed;
}

async function cleanupGenerations(root, keepGen) {
  let d2;
  try {
    d2 = await root.getDirectoryHandle("d2", { create: false });
  } catch {
    return;
  }
  let names;
  try {
    names = await listDirNames(d2);
  } catch {
    return;
  }
  for (const name of names) {
    if (name === keepGen || !name.startsWith("g-") || !GEN_RE.test(name)) continue;
    try {
      await d2.removeEntry(name, { recursive: true });
    } catch {
      // Cleanup is best-effort; the new pointer is already active.
    }
  }
}

/**
 * Activate a generation: write d2/active.json LAST, then delete every other
 * g-* generation directory. Returns the written pointer.
 * @param {FileSystemDirectoryHandle} root
 * @param {{ gen: string, build: string, manifestHash: string }} pointer
 */
export async function activate(root, pointer, options = {}) {
  if (!pointer || typeof pointer !== "object") {
    throw new TypeError("activate: pointer object required");
  }
  const { gen, build, manifestHash, extractor, parts } = pointer;
  genPath(gen); // validates gen name
  if (typeof build !== "string") throw new TypeError("activate: build must be a string");
  if (typeof manifestHash !== "string") throw new TypeError("activate: manifestHash must be a string");
  if (extractor !== undefined && (typeof extractor !== "string" || !extractor)) {
    throw new TypeError("activate: extractor must be a non-empty string");
  }
  const cleanParts = validateParts(parts);
  if (cleanParts === null) throw new TypeError("activate: parts must map part names to fingerprints");
  const active = {
    build,
    manifestHash,
    gen,
    at: Date.now(),
    ...(extractor !== undefined ? { extractor } : {}),
    ...(cleanParts !== undefined ? { parts: cleanParts } : {}),
  };
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(active), options);
  const verified = await readActiveDetailed(root, options);
  if (
    verified.reason !== "ok" ||
    !verified.active ||
    verified.active.gen !== gen ||
    verified.active.manifestHash !== manifestHash
  ) {
    const reason = verified.reason === "ok" ? "mismatch" : verified.reason;
    throw new Error(`activate: active pointer verification failed (${reason})`);
  }
  await cleanupGenerations(root, gen);
  return active;
}
