import test from "node:test";
import assert from "node:assert/strict";
import { createDirectorySource, openFromInput } from "../shim/extract/dir-source.js";

function bytes(text) {
  return new TextEncoder().encode(text);
}

function notFound(name) {
  const err = new Error(`not found: ${name}`);
  err.name = "NotFoundError";
  return err;
}

function bytesFileHandle(name, data) {
  return {
    kind: "file",
    name,
    async getFile() {
      return {
        size: data.length,
        slice(start = 0, end = data.length) {
          const s = Math.max(0, Math.min(start ?? 0, data.length));
          const e = Math.max(s, Math.min(end ?? data.length, data.length));
          return {
            async arrayBuffer() {
              return data.slice(s, e).buffer;
            },
          };
        },
      };
    },
  };
}

function dirHandle(node, prefix = "") {
  const files = node.files ?? {};
  const subdirs = node.dirs ?? {};
  return {
    kind: "directory",
    name: prefix ? prefix.split("/").pop() : "",
    async getDirectoryHandle(name) {
      if (!Object.prototype.hasOwnProperty.call(subdirs, name)) throw notFound(name);
      return dirHandle(subdirs[name], prefix ? `${prefix}/${name}` : name);
    },
    async getFileHandle(name) {
      if (!Object.prototype.hasOwnProperty.call(files, name)) throw notFound(name);
      return bytesFileHandle(name, files[name]);
    },
    async *[Symbol.asyncIterator]() {
      for (const name of Object.keys(files)) yield [name, bytesFileHandle(name, files[name])];
      for (const name of Object.keys(subdirs)) {
        yield [name, dirHandle(subdirs[name], prefix ? `${prefix}/${name}` : name)];
      }
    },
  };
}

function fileLike(relativePath, data) {
  return {
    name: relativePath.split("/").pop(),
    webkitRelativePath: relativePath,
    size: data.length,
    slice(start = 0, end = data.length) {
      const s = Math.max(0, Math.min(start ?? 0, data.length));
      const e = Math.max(s, Math.min(end ?? data.length, data.length));
      return {
        async arrayBuffer() {
          return data.slice(s, e).buffer;
        },
      };
    },
  };
}

const aData = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const bData = bytes("second file contents");

function tree() {
  return {
    dirs: {
      Data: {
        files: {
          "a.data": aData,
          "b.data": bData,
        },
      },
    },
  };
}

async function assertSource(src) {
  assert.deepEqual(await src.readdir("/"), ["Data"]);
  assert.deepEqual(await src.readdir(""), ["Data"]);
  assert.deepEqual(await src.readdir("Data"), ["a.data", "b.data"]);
  assert.equal((await src.stat("/Data/a.data")).size, aData.length);
  assert.equal((await src.stat("Data/b.data")).size, bData.length);

  assert.deepEqual([...(await src.read("/Data/a.data", 3, 4))], [3, 4, 5, 6]);
  assert.deepEqual([...(await src.read("Data/a.data", 8, 10))], [8, 9]);
  assert.deepEqual([...(await src.read("/Data/a.data", 0, 0))], []);
  assert.deepEqual([...(await src.read("/Data/a.data", 50, 5))], []);
  assert.deepEqual(
    [...(await src.read("/Data/b.data", 7, 4))],
    [...bData.subarray(7, 11)],
  );
}

test("createDirectorySource walks a FileSystemDirectoryHandle tree", async () => {
  const src = createDirectorySource(dirHandle(tree()));
  await assertSource(src);
});

test("createDirectorySource rejects missing files and traversal", async () => {
  const src = createDirectorySource(dirHandle(tree()));
  await assert.rejects(() => src.stat("/Data/missing.data"));
  await assert.rejects(() => src.readdir("/Nope"));
  await assert.rejects(() => src.read("../escape", 0, 1), RangeError);
});

test("openFromInput builds the same tree from webkitRelativePath", async () => {
  const files = [
    fileLike("D2R/Data/a.data", aData),
    fileLike("D2R/Data/b.data", bData),
  ];
  const src = openFromInput(files);
  await assertSource(src);
});

test("openFromInput falls back when there is no common top folder", async () => {
  const src = openFromInput([
    fileLike("a.txt", bytes("a")),
    fileLike("sub/b.txt", bytes("bb")),
  ]);
  assert.deepEqual(await src.readdir("/"), ["a.txt", "sub"]);
  assert.deepEqual(await src.readdir("/sub"), ["b.txt"]);
  assert.equal((await src.stat("/sub/b.txt")).size, 2);
  assert.equal(new TextDecoder().decode(await src.read("/a.txt", 0, 1)), "a");
});

test("openFromInput rejects missing paths and traversal", async () => {
  const src = openFromInput([fileLike("D2R/Data/a.data", aData)]);
  assert.deepEqual(await src.readdir("/"), ["Data"]);
  await assert.rejects(() => src.read("/Data/missing.data", 0, 1));
  await assert.rejects(() => src.read("../escape", 0, 1), RangeError);
});
