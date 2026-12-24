// Node `fs` subset over the in-memory VFS from kit-vfs.js plus a small
// in-memory overlay for synchronous writes:
//   vfs = { readFileSync(path), existsSync(path), readdirSync(path), statSync(path) }
//
// The kit worker's `import { readFileSync, openSync, readSync, closeSync,
// writeFileSync, appendFileSync, ... } from "/shim/node/fs.js"` binds to the
// named exports below, which delegate to the VFS installed with `setVfs(vfs)`.
// `createFs(vfs)` returns a standalone fs object over one VFS. Writes stay in
// a module-level overlay (so they work with or without a VFS) and reads check
// the overlay before the VFS.

let current = null;
const overlay = new Map();

export function setVfs(vfs) {
  current = vfs;
}

export function getVfs() {
  return current;
}

function requireVfs(vfs) {
  const v = vfs ?? current;
  if (!v) throw new Error("fs shim: no VFS installed (call setVfs(vfs) first)");
  return v;
}

function normalizeKey(path) {
  const parts = [];
  for (const part of String(path).replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

function decode(bytes, encoding) {
  if (!encoding) return bytes;
  if (typeof encoding !== "string" || encoding === "utf8" || encoding === "utf-8") {
    return new TextDecoder("utf-8").decode(bytes);
  }
  throw new Error(`fs shim: unsupported encoding ${encoding}`);
}

function copyBytes(data) {
  const view = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
  const out = new Uint8Array(view.byteLength);
  out.set(view);
  return out;
}

function bytesFrom(data, options) {
  const encoding = typeof options === "string" ? options : options?.encoding;
  if (typeof data === "string") {
    if (encoding && encoding !== "utf8" && encoding !== "utf-8") {
      throw new Error(`fs shim: unsupported encoding ${encoding}`);
    }
    return new TextEncoder().encode(data);
  }
  if (ArrayBuffer.isView(data) || data instanceof ArrayBuffer || Array.isArray(data)) {
    return copyBytes(data);
  }
  throw new TypeError("fs shim: write data must be a string, Uint8Array, ArrayBuffer or ArrayBufferView");
}

function readFileSyncWith(vfs, file, options) {
  const encoding = typeof options === "string" ? options : options?.encoding;
  const key = normalizeKey(file);
  if (overlay.has(key)) return decode(overlay.get(key).slice(), encoding);
  const bytes = requireVfs(vfs).readFileSync(file);
  return decode(bytes, encoding);
}

function existsSyncWith(vfs, file) {
  if (overlay.has(normalizeKey(file))) return true;
  return requireVfs(vfs).existsSync(file);
}

function statResult(vfs, file) {
  const key = normalizeKey(file);
  if (overlay.has(key)) {
    const size = overlay.get(key).length;
    return { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false, size };
  }
  const st = requireVfs(vfs).statSync(file);
  if (st && typeof st.isFile === "function" && typeof st.isDirectory === "function") {
    return st;
  }
  const isDir = Boolean(st?.isDirectory ?? st?.dir);
  const size = typeof st?.size === "number" ? st.size : 0;
  return { isFile: () => !isDir, isDirectory: () => isDir, size };
}

function writeFileSyncWith(_vfs, file, data, options) {
  overlay.set(normalizeKey(file), bytesFrom(data, options));
}

function existingBytes(vfs, file) {
  const key = normalizeKey(file);
  if (overlay.has(key)) return overlay.get(key);
  const v = vfs ?? current;
  if (!v) return new Uint8Array(0);
  let exists = false;
  try {
    exists = v.existsSync(file);
  } catch {
    exists = false;
  }
  if (!exists) return new Uint8Array(0);
  const raw = v.readFileSync(file);
  if (typeof raw === "string") return new TextEncoder().encode(raw);
  return copyBytes(raw);
}

function appendFileSyncWith(vfs, file, data, options) {
  const add = bytesFrom(data, options);
  const base = existingBytes(vfs, file);
  const merged = new Uint8Array(base.length + add.length);
  merged.set(base, 0);
  merged.set(add, base.length);
  overlay.set(normalizeKey(file), merged);
}

function makeFdTable() {
  return { next: 3, open: new Map() };
}

const moduleFds = makeFdTable();

function fdError(fd, op) {
  const err = new Error(`EBADF: bad file descriptor, unknown fd ${fd} (${op})`);
  err.code = "EBADF";
  return err;
}

function openFd(vfs, table, file, flags = "r") {
  if (flags !== "r") {
    throw new Error(`fs shim: openSync flags ${JSON.stringify(flags)} are not supported (read-only "r" only)`);
  }
  const raw = readFileSyncWith(vfs, file, undefined);
  const bytes = copyBytes(raw);
  let fd = table.next++;
  while (table.open.has(fd)) fd = table.next++;
  table.open.set(fd, { path: file, bytes, position: 0 });
  return fd;
}

function toByteView(buffer) {
  if (ArrayBuffer.isView(buffer)) {
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
  throw new TypeError("fs shim: readSync buffer must be a TypedArray, DataView or ArrayBuffer");
}

function readSyncWith(table, fd, buffer, offset, length, position) {
  const entry = table.open.get(fd);
  if (!entry) throw fdError(fd, "read");
  const view = toByteView(buffer);
  const off = offset === undefined || offset === null ? 0 : offset;
  if (!Number.isInteger(off) || off < 0 || off > view.byteLength) {
    throw new RangeError(`fs shim: readSync offset out of range: ${offset}`);
  }
  const len = length === undefined || length === null ? view.byteLength - off : length;
  if (!Number.isInteger(len) || len < 0 || off + len > view.byteLength) {
    throw new RangeError(`fs shim: readSync length out of range: ${length}`);
  }
  let pos;
  let advance = false;
  if (position === undefined || position === null) {
    pos = entry.position;
    advance = true;
  } else {
    if (!Number.isInteger(position) || position < 0) {
      throw new RangeError(`fs shim: readSync position out of range: ${position}`);
    }
    pos = position;
  }
  const available = Math.max(0, entry.bytes.length - pos);
  const n = Math.min(len, available);
  if (n > 0) view.set(entry.bytes.subarray(pos, pos + n), off);
  if (advance) entry.position = pos + n;
  return n;
}

function closeSyncWith(table, fd) {
  if (!table.open.has(fd)) throw fdError(fd, "close");
  table.open.delete(fd);
}

export function createFs(vfs) {
  const v = requireVfs(vfs);
  const table = makeFdTable();
  return {
    readFileSync(file, options) {
      return readFileSyncWith(v, file, options);
    },
    existsSync(file) {
      return existsSyncWith(v, file);
    },
    readdirSync(dir) {
      return v.readdirSync(dir);
    },
    statSync(file) {
      return statResult(v, file);
    },
    openSync(file, flags) {
      return openFd(v, table, file, flags);
    },
    readSync(fd, buffer, offset, length, position) {
      return readSyncWith(table, fd, buffer, offset, length, position);
    },
    closeSync(fd) {
      return closeSyncWith(table, fd);
    },
    writeFileSync(file, data, options) {
      return writeFileSyncWith(v, file, data, options);
    },
    appendFileSync(file, data, options) {
      return appendFileSyncWith(v, file, data, options);
    },
  };
}

export function readFileSync(file, options) {
  return readFileSyncWith(null, file, options);
}

export function existsSync(file) {
  return existsSyncWith(null, file);
}

export function readdirSync(dir) {
  return requireVfs(null).readdirSync(dir);
}

export function statSync(file) {
  return statResult(null, file);
}

export function openSync(file, flags) {
  return openFd(null, moduleFds, file, flags);
}

export function readSync(fd, buffer, offset, length, position) {
  return readSyncWith(moduleFds, fd, buffer, offset, length, position);
}

export function closeSync(fd) {
  return closeSyncWith(moduleFds, fd);
}

export function writeFileSync(file, data, options) {
  return writeFileSyncWith(null, file, data, options);
}

export function appendFileSync(file, data, options) {
  return appendFileSyncWith(null, file, data, options);
}

const fs = {
  createFs,
  setVfs,
  getVfs,
  readFileSync,
  existsSync,
  readdirSync,
  statSync,
  openSync,
  readSync,
  closeSync,
  writeFileSync,
  appendFileSync,
};
export default fs;
