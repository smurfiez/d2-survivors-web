// OPFS extraction output writer: writes into a generation directory
// d2/<gen>/<path>. The caller activates the generation (d2/active.json) LAST,
// via activate() from shim/opfs.js, after the extractor's done event.

function validateGen(gen) {
  if (typeof gen !== "string" || gen.length === 0) {
    throw new TypeError("gen must be a non-empty string");
  }
  if (
    gen === "." ||
    gen === ".." ||
    gen === "active.json" ||
    gen.includes("/") ||
    gen.includes("\\") ||
    gen.includes("\0")
  ) {
    throw new RangeError(`invalid generation: ${gen}`);
  }
  return gen;
}

function segments(path) {
  if (typeof path !== "string") throw new TypeError("path must be a string");
  if (path.includes("\0")) throw new RangeError(`invalid path: ${path}`);
  if (path === "") return [];
  if (path.startsWith("/") || path.includes("\\")) {
    throw new RangeError(`invalid path: ${path}`);
  }
  const parts = path.split("/");
  if (parts.some((s) => s === "..")) throw new RangeError(`path escapes root: ${path}`);
  if (parts.some((s) => s === "" || s === ".")) {
    throw new RangeError(`invalid path: ${path}`);
  }
  return parts;
}

async function getDir(root, parts, create) {
  let dir = root;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

export function createOpfsWriter(rootDirHandle, gen) {
  if (!rootDirHandle) throw new TypeError("rootDirHandle is required");
  validateGen(gen);
  const genParts = ["d2", gen];

  return {
    gen,

    async mkdir(path) {
      const parts = segments(path);
      await getDir(rootDirHandle, [...genParts, ...parts], true);
    },

    async writeFile(path, bytes) {
      if (!(bytes instanceof Uint8Array)) {
        bytes = new Uint8Array(bytes);
      }
      const parts = segments(path);
      if (parts.length === 0) throw new RangeError("writeFile requires a file path");
      const name = parts.pop();
      const dir = await getDir(rootDirHandle, [...genParts, ...parts], true);
      const handle = await dir.getFileHandle(name, { create: true });
      const sync = await handle.createSyncAccessHandle();
      try {
        let written = 0;
        while (written < bytes.length) {
          const chunk = written === 0 ? bytes : bytes.subarray(written);
          const n = sync.write(chunk, { at: written });
          if (!(n > 0)) throw new Error(`short write at ${path}`);
          written += n;
        }
        sync.truncate(bytes.length);
      } finally {
        sync.close();
      }
    },

    async exists(path) {
      const parts = segments(path);
      if (parts.length === 0) {
        try {
          await getDir(rootDirHandle, genParts, false);
          return true;
        } catch {
          return false;
        }
      }
      const all = [...genParts, ...parts];
      let dir = rootDirHandle;
      for (let i = 0; i < all.length - 1; i++) {
        try {
          dir = await dir.getDirectoryHandle(all[i], { create: false });
        } catch {
          return false;
        }
      }
      const name = all[all.length - 1];
      try {
        await dir.getFileHandle(name, { create: false });
        return true;
      } catch {
        try {
          await dir.getDirectoryHandle(name, { create: false });
          return true;
        } catch {
          return false;
        }
      }
    },

    async readdir(path) {
      const parts = segments(path);
      const dir = await getDir(rootDirHandle, [...genParts, ...parts], false);
      const names = [];
      for await (const [name] of dir) {
        names.push(name);
      }
      return names.sort();
    },
  };
}
