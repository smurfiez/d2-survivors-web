// Async input sources for the extraction sync-FS broker:
//   createDirectorySource(FileSystemDirectoryHandle)
//   openFromInput(FileList | Iterable<File-like>)
// Both expose { read(path, offset, length), stat(path), readdir(path) }.

function splitPath(path) {
  if (typeof path !== "string") throw new TypeError("path must be a string");
  const parts = path
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s !== "" && s !== ".");
  if (parts.some((s) => s === "..")) throw new RangeError(`path escapes root: ${path}`);
  return parts;
}

function notFound(path) {
  const err = new Error(`no such file or directory: ${path}`);
  err.name = "NotFoundError";
  err.code = "ENOENT";
  return err;
}

function isNotFound(err) {
  return Boolean(err) && (err.name === "NotFoundError" || err.code === "ENOENT");
}

function readBounds(size, offset, length) {
  const start = Math.max(0, Number.isFinite(offset) ? Math.trunc(offset) : 0);
  let end;
  if (length === undefined || length === null) end = size;
  else end = start + Math.max(0, Number.isFinite(length) ? Math.trunc(length) : 0);
  return [Math.min(start, size), Math.min(end, size)];
}

async function dirAt(root, parts) {
  let dir = root;
  for (const part of parts) {
    try {
      dir = await dir.getDirectoryHandle(part);
    } catch (err) {
      if (isNotFound(err)) throw notFound(parts.join("/"));
      throw err;
    }
  }
  return dir;
}

async function fileAt(root, parts) {
  if (parts.length === 0) throw new TypeError("path is a directory");
  const dir = await dirAt(root, parts.slice(0, -1));
  const name = parts[parts.length - 1];
  try {
    return await dir.getFileHandle(name);
  } catch (err) {
    if (isNotFound(err)) throw notFound(parts.join("/"));
    throw err;
  }
}

export function createDirectorySource(handle) {
  if (!handle) throw new TypeError("handle is required");

  return {
    async read(path, offset = 0, length) {
      const parts = splitPath(path);
      const fileHandle = await fileAt(handle, parts);
      const file = await fileHandle.getFile();
      const [start, end] = readBounds(file.size, offset, length);
      const buf = await file.slice(start, end).arrayBuffer();
      return new Uint8Array(buf);
    },

    async stat(path) {
      const parts = splitPath(path);
      const fileHandle = await fileAt(handle, parts);
      const file = await fileHandle.getFile();
      return { size: file.size };
    },

    async readdir(path) {
      const parts = splitPath(path);
      const dir = await dirAt(handle, parts);
      const names = [];
      for await (const [name] of dir) names.push(name);
      return names.sort();
    },
  };
}

export function openFromInput(fileList) {
  if (!fileList) throw new TypeError("fileList is required");
  const input = Array.from(fileList);
  const entries = [];
  for (const file of input) {
    if (!file) continue;
    const raw = file.webkitRelativePath || file.name || "";
    const parts = splitPath(raw);
    if (parts.length === 0) continue;
    entries.push({ file, parts });
  }

  // A directory picker's webkitRelativePath starts with the picked folder's
  // name; the directory handle source is rooted at that folder, so strip the
  // shared top segment to give both sources the same tree.
  let strip = 0;
  if (entries.length > 0) {
    const top = entries[0].parts[0];
    if (entries.every((e) => e.parts.length > 1 && e.parts[0] === top)) strip = 1;
  }

  const files = new Map();
  const dirs = new Set([""]);
  for (const { file, parts } of entries) {
    const relParts = parts.slice(strip);
    if (relParts.length === 0) continue;
    const key = relParts.join("/");
    let cur = "";
    for (let i = 0; i < relParts.length - 1; i++) {
      cur = cur ? `${cur}/${relParts[i]}` : relParts[i];
      dirs.add(cur);
    }
    files.set(key, file);
  }

  function lookup(path) {
    const parts = splitPath(path);
    const key = parts.join("/");
    const file = files.get(key);
    if (!file) {
      if (dirs.has(key)) throw new TypeError(`path is a directory: ${path}`);
      throw notFound(key);
    }
    return { key, file };
  }

  return {
    async read(path, offset = 0, length) {
      const { file } = lookup(path);
      const size = typeof file.size === "number" ? file.size : (await file.slice(0).arrayBuffer()).byteLength;
      const [start, end] = readBounds(size, offset, length);
      const buf = await file.slice(start, end).arrayBuffer();
      return new Uint8Array(buf);
    },

    async stat(path) {
      const { file } = lookup(path);
      let size = file.size;
      if (typeof size !== "number") size = (await file.slice(0).arrayBuffer()).byteLength;
      return { size };
    },

    async readdir(path) {
      const parts = splitPath(path);
      const key = parts.join("/");
      if (!dirs.has(key)) throw notFound(key);
      const prefix = key ? `${key}/` : "";
      const names = new Set();
      for (const fileKey of files.keys()) {
        if (!fileKey.startsWith(prefix)) continue;
        const rest = fileKey.slice(prefix.length);
        if (rest && !rest.includes("/")) names.add(rest);
      }
      for (const dirKey of dirs) {
        if (!dirKey || !dirKey.startsWith(prefix)) continue;
        const rest = dirKey.slice(prefix.length);
        if (rest && !rest.includes("/")) names.add(rest);
      }
      return [...names].sort();
    },
  };
}
