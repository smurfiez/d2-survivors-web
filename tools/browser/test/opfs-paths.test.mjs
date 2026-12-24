import test from "node:test";
import assert from "node:assert/strict";
import {
  MANIFEST_PATH,
  d2OpfsPath,
  isDataJson,
  readManifest,
  writeManifest,
} from "../shim/opfs.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

test("maps /d2 urls into the OPFS tree", () => {
  assert.equal(d2OpfsPath("/d2/items.json"), "d2/items.json");
  assert.equal(d2OpfsPath("/d2/a/b.png"), "d2/a/b.png");
  assert.throws(() => d2OpfsPath("/d2/../x"));
});

test("rejects non-/d2 and malformed paths", () => {
  assert.throws(() => d2OpfsPath("/shim/seed.js"));
  assert.throws(() => d2OpfsPath("/d2/"));
  assert.throws(() => d2OpfsPath("/d2/a//b"));
  assert.throws(() => d2OpfsPath("/d2/a%00b"));
  assert.equal(d2OpfsPath("/d2/a%20b.png"), "d2/a b.png");
});

test("isDataJson only matches .json pathnames", () => {
  assert.equal(isDataJson("/d2/items.json"), true);
  assert.equal(isDataJson("/d2/items.json?v=1"), true);
  assert.equal(isDataJson("/d2/a/b.png"), false);
  assert.equal(isDataJson("/d2/sprites/atlas.json.bak"), false);
});

test("writeManifest writes the marker last; readManifest reads or returns null", async () => {
  const root = fakeRoot();
  assert.equal(await readManifest(root), null);
  const m = { build: "dev", manifestHash: "seed", at: 123 };
  await writeManifest(root, m);
  assert.deepEqual(await readManifest(root), m);
  assert.equal(MANIFEST_PATH, "d2/.d2s-manifest.json");
  assert.equal(root.stat(MANIFEST_PATH), JSON.stringify(m));
});

// Minimal in-memory OPFS fake (nested handles).
function fakeRoot() {
  const rootNode = { dirs: new Map(), files: new Map() };
  const handleFor = (node, path) => ({
    async getDirectoryHandle(name, opts = {}) {
      let child = node.dirs.get(name);
      if (!child) {
        if (!opts.create) throw new Error(`NotFoundError: ${name}`);
        child = { dirs: new Map(), files: new Map() };
        node.dirs.set(name, child);
      }
      return handleFor(child, path ? `${path}/${name}` : name);
    },
    async getFileHandle(name, opts = {}) {
      let file = node.files.get(name);
      if (!file) {
        if (!opts.create) throw new Error(`NotFoundError: ${name}`);
        file = new Uint8Array();
        node.files.set(name, file);
      }
      return {
        async getFile() {
          return {
            size: file.length,
            async text() { return dec.decode(file); },
            async arrayBuffer() { return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength); },
          };
        },
        async createWritable() {
          return {
            async write(data) {
              file = typeof data === "string" ? enc.encode(data) : new Uint8Array(data);
              node.files.set(name, file);
            },
            async close() {},
          };
        },
      };
    },
  });
  const root = handleFor(rootNode, "");
  root.stat = (relPath) => {
    const parts = relPath.split("/");
    let node = rootNode;
    for (const p of parts.slice(0, -1)) node = node?.dirs.get(p);
    const bytes = node?.files.get(parts.at(-1));
    return bytes ? dec.decode(bytes) : null;
  };
  return root;
}
