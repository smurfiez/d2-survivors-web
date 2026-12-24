// OPFS extraction output writer using synchronous file access handles.

function segments(path) {
  if (typeof path !== "string") throw new TypeError("path must be a string");
  const parts = path.replace(/\\/g, "/").split("/").filter((s) => s !== "" && s !== ".");
  if (parts.some((s) => s === "..")) throw new RangeError(`path escapes root: ${path}`);
  return parts;
}

async function getDir(root, parts, create) {
  let dir = root;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

export function createOpfsWriter(rootDirHandle) {
  if (!rootDirHandle) throw new TypeError("rootDirHandle is required");

  return {
    async mkdir(path) {
      const parts = segments(path);
      await getDir(rootDirHandle, parts, true);
    },

    async writeFile(path, bytes) {
      if (!(bytes instanceof Uint8Array)) {
        bytes = new Uint8Array(bytes);
      }
      const parts = segments(path);
      if (parts.length === 0) throw new RangeError("writeFile requires a file path");
      const name = parts.pop();
      const dir = await getDir(rootDirHandle, parts, true);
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
      if (parts.length === 0) return true;
      let dir = rootDirHandle;
      for (let i = 0; i < parts.length - 1; i++) {
        try {
          dir = await dir.getDirectoryHandle(parts[i], { create: false });
        } catch {
          return false;
        }
      }
      const name = parts[parts.length - 1];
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
      const dir = await getDir(rootDirHandle, parts, false);
      const names = [];
      for await (const [name] of dir) {
        names.push(name);
      }
      return names.sort();
    },
  };
}
