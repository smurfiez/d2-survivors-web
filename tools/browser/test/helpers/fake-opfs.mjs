// Minimal in-memory FileSystemDirectoryHandle fake for tests.
// Root exposes `.files` (Map<relative path, Uint8Array>) and `.dirs` (Set of dir paths).

function notFound(message) {
  const err = new Error(message);
  err.name = "NotFoundError";
  return err;
}

function childPath(prefix, name) {
  return prefix ? `${prefix}/${name}` : name;
}

export function fakeDirHandle(root = { files: new Map(), dirs: new Set([""]) }, prefix = "") {
  function ensureDir(path) {
    const parts = path.split("/").filter(Boolean);
    let cur = "";
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      root.dirs.add(cur);
    }
  }

  function isDir(path) {
    return root.dirs.has(path);
  }

  const dir = {
    get files() {
      return root.files;
    },
    get dirs() {
      return root.dirs;
    },
    get kind() {
      return "directory";
    },
    get name() {
      return prefix ? prefix.split("/").pop() : "";
    },

    async getDirectoryHandle(name, { create = false } = {}) {
      const path = childPath(prefix, name);
      if (root.files.has(path)) {
        const err = new Error(`not a directory: ${path}`);
        err.name = "TypeMismatchError";
        throw err;
      }
      if (!isDir(path)) {
        if (!create) throw notFound(`directory not found: ${path}`);
        ensureDir(path);
      }
      return fakeDirHandle(root, path);
    },

    async getFileHandle(name, { create = false } = {}) {
      const path = childPath(prefix, name);
      if (isDir(path)) {
        const err = new Error(`not a file: ${path}`);
        err.name = "TypeMismatchError";
        throw err;
      }
      if (!root.files.has(path)) {
        if (!create) throw notFound(`file not found: ${path}`);
        ensureDir(prefix);
        root.files.set(path, new Uint8Array(0));
      }
      return fakeFileHandle(root, path);
    },

    async removeEntry(name, { recursive = false } = {}) {
      const path = childPath(prefix, name);
      if (root.files.has(path)) {
        root.files.delete(path);
        return;
      }
      if (isDir(path)) {
        const sub = `${path}/`;
        const children = [...root.files.keys()].filter((k) => k.startsWith(sub));
        const subdirs = [...root.dirs].filter((d) => d.startsWith(sub));
        if (!recursive && (children.length || subdirs.length)) {
          const err = new Error(`directory not empty: ${path}`);
          err.name = "InvalidModificationError";
          throw err;
        }
        for (const k of children) root.files.delete(k);
        for (const d of subdirs) root.dirs.delete(d);
        root.dirs.delete(path);
        return;
      }
      throw notFound(`entry not found: ${path}`);
    },

    async *entries() {
      const seen = new Set();
      for (const path of root.files.keys()) {
        const rel = prefix ? path.slice(prefix.length + 1) : path;
        if (prefix && !path.startsWith(`${prefix}/`)) continue;
        if (rel.includes("/")) continue;
        seen.add(rel);
        yield [rel, fakeFileHandle(root, path)];
      }
      for (const dirPath of root.dirs) {
        if (!dirPath || dirPath === prefix) continue;
        if (prefix && !dirPath.startsWith(`${prefix}/`)) continue;
        const rel = prefix ? dirPath.slice(prefix.length + 1) : dirPath;
        if (rel.includes("/")) continue;
        if (seen.has(rel)) continue;
        yield [rel, fakeDirHandle(root, dirPath)];
      }
    },

    async *keys() {
      for await (const [name] of dir) yield name;
    },

    async *values() {
      for await (const [, handle] of dir) yield handle;
    },

    [Symbol.asyncIterator]() {
      return dir.entries();
    },
  };

  return dir;
}

function fakeFileHandle(root, path) {
  return {
    kind: "file",
    name: path.split("/").pop(),

    async createSyncAccessHandle() {
      let buf = root.files.get(path) ?? new Uint8Array(0);
      let closed = false;
      const check = () => {
        if (closed) throw new Error("sync access handle is closed");
      };
      return {
        read(target, { at = 0 } = {}) {
          check();
          const src = buf.subarray(at, at + target.length);
          target.set(src);
          return src.length;
        },
        write(data, { at = 0 } = {}) {
          check();
          const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
          const end = at + bytes.length;
          if (end > buf.length) {
            const next = new Uint8Array(end);
            next.set(buf);
            buf = next;
          }
          buf.set(bytes, at);
          root.files.set(path, buf);
          return bytes.length;
        },
        truncate(size) {
          check();
          if (size < buf.length) {
            buf = buf.slice(0, size);
          } else if (size > buf.length) {
            const next = new Uint8Array(size);
            next.set(buf);
            buf = next;
          }
          root.files.set(path, buf);
        },
        getSize() {
          check();
          return buf.length;
        },
        flush() {
          check();
        },
        close() {
          check();
          closed = true;
        },
      };
    },

    async getFile() {
      const bytes = root.files.get(path) ?? new Uint8Array(0);
      const makeFile = (data) => ({
        size: data.length,
        async arrayBuffer() {
          return data.slice().buffer;
        },
        async text() {
          return new TextDecoder().decode(data);
        },
        slice(start = 0, end = data.length) {
          const s = Math.max(0, Math.min(Number(start) || 0, data.length));
          const e = Math.max(s, Math.min(Number(end) || data.length, data.length));
          return makeFile(data.slice(s, e));
        },
      });
      return makeFile(bytes);
    },
  };
}
