// Node `fs` subset over the in-memory VFS from kit-vfs.js:
//   vfs = { readFileSync(path), existsSync(path), readdirSync(path), statSync(path) }
//
// The kit worker's `import { readFileSync, ... } from "/shim/node/fs.js"` binds
// to the named exports below, which delegate to the VFS installed with
// `setVfs(vfs)`. `createFs(vfs)` returns a standalone fs object over one VFS.

let current = null;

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

function decode(bytes, encoding) {
  if (!encoding) return bytes;
  if (typeof encoding !== "string" || encoding === "utf8" || encoding === "utf-8") {
    return new TextDecoder("utf-8").decode(bytes);
  }
  throw new Error(`fs shim: unsupported encoding ${encoding}`);
}

function readFileSyncWith(vfs, file, options) {
  const bytes = requireVfs(vfs).readFileSync(file);
  const encoding = typeof options === "string" ? options : options?.encoding;
  return decode(bytes, encoding);
}

function statResult(vfs, file) {
  const st = requireVfs(vfs).statSync(file);
  if (st && typeof st.isFile === "function" && typeof st.isDirectory === "function") {
    return st;
  }
  const isDir = Boolean(st?.isDirectory ?? st?.dir);
  const size = typeof st?.size === "number" ? st.size : 0;
  return { isFile: () => !isDir, isDirectory: () => isDir, size };
}

export function createFs(vfs) {
  const v = requireVfs(vfs);
  return {
    readFileSync(file, options) {
      return readFileSyncWith(v, file, options);
    },
    existsSync(file) {
      return v.existsSync(file);
    },
    readdirSync(dir) {
      return v.readdirSync(dir);
    },
    statSync(file) {
      return statResult(v, file);
    },
  };
}

export function readFileSync(file, options) {
  return readFileSyncWith(null, file, options);
}

export function existsSync(file) {
  return requireVfs(null).existsSync(file);
}

export function readdirSync(dir) {
  return requireVfs(null).readdirSync(dir);
}

export function statSync(file) {
  return statResult(null, file);
}

const fs = { createFs, setVfs, getVfs, readFileSync, existsSync, readdirSync, statSync };
export default fs;
