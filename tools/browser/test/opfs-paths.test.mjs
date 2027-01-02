import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "../shim/vendor/fflate.js";
import * as opfs from "../shim/opfs.js";
import {
  MANIFEST_PATH,
  activate,
  contentTypeFor,
  d2OpfsPath,
  genPath,
  newGeneration,
  readActive,
  readManifest,
  readOpfsFile,
  sweepOrphanGenerations,
  writeOpfsFile,
} from "../shim/opfs.js";
import { seedZip } from "../shim/seed.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();

test("sweepOrphanGenerations removes leaked non-active generations and keeps the active one", async () => {
  const state = { files: new Map(), dirs: new Set([""]) };
  const root = fakeDirHandle(state);
  const activeGen = await newGeneration(root, { build: "b" });
  await writeOpfsFile(root, `${genPath(activeGen)}/items.json`, "{}");
  await activate(root, { gen: activeGen, build: "b", manifestHash: "h" });
  // Simulate leaked staging generations created after activation.
  const leakedGen = await newGeneration(root, { build: "b" });
  await writeOpfsFile(root, `${genPath(leakedGen)}/items.json`, "{}");
  const orphanGen = await newGeneration(root, { build: "b" });
  await writeOpfsFile(root, `${genPath(orphanGen)}/items.json`, "{}");
  assert.equal(await readActive(root).then((a) => a.gen), activeGen);

  const removed = await sweepOrphanGenerations(root);
  assert.deepEqual(removed.sort(), [leakedGen, orphanGen].sort());
  assert.equal(state.dirs.has(genPath(activeGen)), true);
  assert.equal(state.dirs.has(genPath(leakedGen)), false);
  assert.equal(state.dirs.has(genPath(orphanGen)), false);
  assert.equal(await readActive(root).then((a) => a.gen), activeGen);
  assert.deepEqual(await sweepOrphanGenerations(root), []);
});

test("maps /d2 urls relative to a generation directory", () => {
  assert.equal(d2OpfsPath("/d2/items.json"), "items.json");
  assert.equal(d2OpfsPath("/d2/a/b.png"), "a/b.png");
  assert.equal(d2OpfsPath("/d2/items.json?v=1"), "items.json");
  assert.equal(d2OpfsPath("/d2/a%20b.png"), "a b.png");
});

test("rejects non-/d2, traversal and malformed paths", () => {
  assert.throws(() => d2OpfsPath(42), TypeError);
  assert.throws(() => d2OpfsPath("/shim/seed.js"));
  assert.throws(() => d2OpfsPath("/d2/"));
  assert.throws(() => d2OpfsPath("/d2/../x"));
  assert.throws(() => d2OpfsPath("/d2/a/../b"));
  assert.throws(() => d2OpfsPath("/d2/%2e%2e/x"));
  assert.throws(() => d2OpfsPath("/d2/a/./b"));
  assert.throws(() => d2OpfsPath("/d2/a//b"));
  assert.throws(() => d2OpfsPath("/d2/a%00b"));
  assert.throws(() => d2OpfsPath("/d2/a\\b"));
  assert.throws(() => d2OpfsPath("/d2/%zz"));
});

test("contentTypeFor maps extensions and ignores query/hash", () => {
  assert.equal(contentTypeFor("/d2/items.json"), "application/json; charset=utf-8");
  assert.equal(contentTypeFor("/d2/items.json?v=1"), "application/json; charset=utf-8");
  assert.equal(contentTypeFor("/d2/audio/a.m4a"), "audio/mp4");
  assert.equal(contentTypeFor("/d2/img/A.PNG"), "image/png");
  assert.equal(contentTypeFor("/d2/x.bin"), "application/octet-stream");
  assert.equal(contentTypeFor("/d2/noext"), "application/octet-stream");
  assert.equal(contentTypeFor("/d2/dir.json/file"), "application/octet-stream");
});

test("genPath validates generation directory names", () => {
  assert.equal(genPath("g-123"), "d2/g-123");
  assert.equal(genPath("g-1735000000000"), "d2/g-1735000000000");
  for (const bad of ["", "g-", "active.json", "../x", "g-../x", "g-1/../../x", "g-1/x", "G-1"]) {
    assert.throws(() => genPath(bad));
  }
});

test("MANIFEST_PATH is the active pointer", () => {
  assert.equal(MANIFEST_PATH, "d2/active.json");
});

test("readActive returns null when the pointer is absent, invalid or unsafe", async () => {
  const root = fakeRoot();
  assert.equal(await readActive(root), null);

  await writeOpfsFile(root, MANIFEST_PATH, "{not json");
  assert.equal(await readActive(root), null);

  const unsafe = { build: "dev", manifestHash: "h", gen: "../evil", at: 1 };
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(unsafe));
  assert.equal(await readActive(root), null);

  const missing = { build: "dev", gen: "g-1", at: 1 };
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(missing));
  assert.equal(await readActive(root), null);

  const badAt = { build: "dev", manifestHash: "h", gen: "g-1", at: "now" };
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(badAt));
  assert.equal(await readActive(root), null);

  const valid = { build: "dev", manifestHash: "h", gen: "g-1", at: 123 };
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(valid));
  assert.deepEqual(await readActive(root), valid);
  assert.deepEqual(await readManifest(root), valid);
});

test("newGeneration creates unique g-<ts> directories", async () => {
  const root = fakeRoot();
  const a = await newGeneration(root, { build: "dev", manifestHash: "h" });
  const b = await newGeneration(root, { build: "dev", manifestHash: "h" });
  assert.match(a, /^g-[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/);
  assert.match(b, /^g-[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/);
  assert.notEqual(a, b);
  assert.equal(await isDir(root, genPath(a)), true);
  assert.equal(await isDir(root, genPath(b)), true);
});

test("activate writes active.json and deletes other generations", async () => {
  const root = fakeRoot();
  const gen1 = await newGeneration(root);
  await writeOpfsFile(root, `${genPath(gen1)}/items.json`, "old");
  const gen2 = await newGeneration(root);
  await writeOpfsFile(root, `${genPath(gen2)}/items.json`, "new");
  await writeOpfsFile(root, "d2/keep.txt", "keep");

  const pointer = await activate(root, { gen: gen1, build: "b1", manifestHash: "h1" });
  assert.equal(pointer.gen, gen1);
  assert.equal(pointer.build, "b1");
  assert.equal(pointer.manifestHash, "h1");
  assert.equal(typeof pointer.at, "number");
  assert.deepEqual(await readActive(root), pointer);
  assert.equal(await isDir(root, genPath(gen1)), true);
  assert.equal(await isDir(root, genPath(gen2)), false);
  assert.equal(await isDir(root, "d2/keep.txt"), false);

  // A later unactivated generation leaves the old pointer active.
  const gen3 = await newGeneration(root);
  await writeOpfsFile(root, `${genPath(gen3)}/items.json`, "partial");
  assert.deepEqual(await readActive(root), pointer);
  assert.equal(await isDir(root, genPath(gen1)), true);

  const pointer2 = await activate(root, { gen: gen3, build: "b2", manifestHash: "h2" });
  assert.equal(pointer2.gen, gen3);
  assert.deepEqual(await readActive(root), pointer2);
  assert.equal(await isDir(root, genPath(gen1)), false);
  assert.equal(await isDir(root, genPath(gen3)), true);
  assert.equal(await readText(root, `${genPath(gen3)}/items.json`), "partial");
});

test("activate and readActive round-trip extractor identity and part fingerprints", async () => {
  const root = fakeRoot();
  const gen = await newGeneration(root);
  const parts = { Items: "aaaaaaaaaaaaaaaa", Monsters: "bbbbbbbbbbbbbbbb" };
  const pointer = await activate(root, {
    gen,
    build: "b1",
    manifestHash: "h1",
    extractor: "ext-1234567890ab",
    parts,
  });
  assert.equal(pointer.extractor, "ext-1234567890ab");
  assert.deepEqual(pointer.parts, parts);
  assert.deepEqual(await readActive(root), pointer);

  await assert.rejects(
    () => activate(root, { gen, build: "b", manifestHash: "h", extractor: "" }),
    /extractor/,
  );
  await assert.rejects(
    () => activate(root, { gen, build: "b", manifestHash: "h", parts: { Items: 1 } }),
    /parts/,
  );
  assert.deepEqual(await readActive(root), pointer);

  // A manually written pointer with a non-string extractor is invalid.
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify({ ...pointer, extractor: 5 }));
  assert.equal(await readActive(root), null);
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify({ ...pointer, parts: { Items: 5 } }));
  assert.equal(await readActive(root), null);
});

test("activate rejects unsafe generations and missing pointer fields", async () => {
  const root = fakeRoot();
  await assert.rejects(() => activate(root, { gen: "../x", build: "b", manifestHash: "h" }));
  await assert.rejects(() => activate(root, { gen: "g-1", manifestHash: "h" }));
  await assert.rejects(() => activate(root, { gen: "g-1", build: "b" }));
  assert.equal(await readActive(root), null);
});

test("seedZip unpacks into a new generation and activates it; failures keep old pointer", async () => {
  const root = fakeRoot();
  const zip = zipSync({
    "d2/items.json": strToU8('{"ok":1}'),
    "d2/assets/hero.bin": new Uint8Array([1, 2, 3]),
  });
  const { gen, written } = await seedZip(zip, root);
  assert.equal(written, 2);
  assert.match(gen, /^g-/);
  const active = await readActive(root);
  assert.equal(active.gen, gen);
  assert.equal(active.build, "dev");
  assert.equal(active.manifestHash, "seed");
  assert.equal(await readText(root, `${genPath(gen)}/items.json`), '{"ok":1}');

  const bad = zipSync({ "../evil.txt": strToU8("nope") });
  await assert.rejects(() => seedZip(bad, root), /traversal/);
  assert.equal((await readActive(root)).gen, gen);
});

test("writeOpfsFile falls back to createWritable when createSyncAccessHandle is absent", async () => {
  const root = fakeRoot();
  await writeOpfsFile(root, "d2/g-1/fallback.txt", "hello");
  assert.equal(await readText(root, "d2/g-1/fallback.txt"), "hello");
  await writeOpfsFile(root, "d2/g-1/fallback.txt", enc.encode("hi"));
  assert.equal(await readText(root, "d2/g-1/fallback.txt"), "hi");
});

test("writeOpfsFile uses createSyncAccessHandle in worker context, even with createWritable throwing/absent", async () => {
  for (const writable of ["throw", "absent"]) {
    let closed = 0;
    const root = fakeRoot({ sync: true, writable, onClose: () => { closed++; } });

    await writeOpfsFile(root, "d2/g-1/items.json", '{"a":1}');
    assert.equal(await readText(root, "d2/g-1/items.json"), '{"a":1}');

    // Overwrite with shorter bytes: truncate() must drop the old tail.
    await writeOpfsFile(root, "d2/g-1/items.json", new Uint8Array([1, 2, 3, 4, 5]));
    assert.deepEqual([...await readBytes(root, "d2/g-1/items.json")], [1, 2, 3, 4, 5]);
    await writeOpfsFile(root, "d2/g-1/items.json", "ab");
    assert.equal(await readText(root, "d2/g-1/items.json"), "ab");

    // ArrayBuffer and ArrayBuffer view inputs.
    await writeOpfsFile(root, "d2/g-1/ab.bin", new Uint8Array([9, 8, 7]).buffer);
    assert.deepEqual([...await readBytes(root, "d2/g-1/ab.bin")], [9, 8, 7]);
    const view = new Uint8Array([0, 4, 5, 0]).subarray(1, 3);
    await writeOpfsFile(root, "d2/g-1/view.bin", view);
    assert.deepEqual([...await readBytes(root, "d2/g-1/view.bin")], [4, 5]);

    // Empty write truncates to zero.
    await writeOpfsFile(root, "d2/g-1/empty.bin", new Uint8Array());
    assert.equal((await readBytes(root, "d2/g-1/empty.bin")).length, 0);

    assert.equal(closed, 6);
  }
});

test("writeOpfsFile closes the sync access handle when a write fails", async () => {
  let closed = 0;
  const root = fakeRoot({ sync: true, writable: "throw", failWrite: true, onClose: () => { closed++; } });
  await assert.rejects(() => writeOpfsFile(root, "d2/g-1/fail.bin", new Uint8Array([1])));
  assert.equal(closed, 1);
});

// Minimal in-memory OPFS fake (nested handles, iteration, recursive remove).
// opts.sync adds createSyncAccessHandle (worker context); opts.writable is
// "default" | "throw" | "absent".
function fakeRoot(rootOpts = {}) {
  const makeDir = () => ({ dirs: new Map(), files: new Map() });
  const rootNode = makeDir();
  const handleFor = (node) => {
    const handle = {
      async getDirectoryHandle(name, opts = {}) {
        let child = node.dirs.get(name);
        if (!child) {
          if (!opts.create) throw new Error(`NotFoundError: ${name}`);
          child = makeDir();
          node.dirs.set(name, child);
        }
        return handleFor(child);
      },
      async getFileHandle(name, opts = {}) {
        let file = node.files.get(name);
        if (!file) {
          if (!opts.create) throw new Error(`NotFoundError: ${name}`);
          file = new Uint8Array();
          node.files.set(name, file);
        }
        const fileHandle = {
          async getFile() {
            return {
              size: file.length,
              async text() { return dec.decode(file); },
              async arrayBuffer() {
                return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
              },
            };
          },
        };
        if (rootOpts.sync) {
          fileHandle.createSyncAccessHandle = async () => {
            let open = true;
            const ensureOpen = () => { if (!open) throw new Error("InvalidStateError: handle closed"); };
            return {
              write(bytes, options = {}) {
                ensureOpen();
                if (rootOpts.failWrite) throw new Error("write failed");
                const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
                const at = options.at ?? 0;
                const end = at + src.length;
                if (end > file.length) {
                  const grown = new Uint8Array(end);
                  grown.set(file, 0);
                  file = grown;
                }
                file.set(src, at);
                node.files.set(name, file);
                return src.length;
              },
              truncate(len) {
                ensureOpen();
                const next = new Uint8Array(len);
                next.set(file.subarray(0, Math.min(file.length, len)));
                file = next;
                node.files.set(name, file);
                return len;
              },
              close() {
                ensureOpen();
                open = false;
                if (rootOpts.onClose) rootOpts.onClose();
              },
            };
          };
        }
        if (rootOpts.writable === "absent") {
          // no createWritable on this handle
        } else if (rootOpts.writable === "throw") {
          fileHandle.createWritable = async () => {
            throw new Error("createWritable unavailable");
          };
        } else {
          fileHandle.createWritable = async () => ({
            async write(data) {
              file = typeof data === "string" ? enc.encode(data) : new Uint8Array(data);
              node.files.set(name, file);
            },
            async close() {},
          });
        }
        return fileHandle;
      },
      async removeEntry(name, opts = {}) {
        if (node.files.has(name)) {
          node.files.delete(name);
          return;
        }
        const child = node.dirs.get(name);
        if (!child) throw new Error(`NotFoundError: ${name}`);
        if ((child.dirs.size || child.files.size) && !opts.recursive) {
          throw new Error(`InvalidModificationError: ${name}`);
        }
        node.dirs.delete(name);
      },
      async *entries() {
        for (const name of node.dirs.keys()) yield [name, handleFor(node.dirs.get(name))];
        for (const name of node.files.keys()) yield [name, null];
      },
      async *keys() {
        for (const name of node.dirs.keys()) yield name;
        for (const name of node.files.keys()) yield name;
      },
      [Symbol.asyncIterator]() {
        return this.entries();
      },
    };
    return handle;
  };
  const root = handleFor(rootNode);

  const findNode = (relPath) => {
    const parts = relPath.split("/");
    let node = rootNode;
    for (const p of parts.slice(0, -1)) {
      node = node?.dirs.get(p);
      if (!node) return null;
    }
    return node;
  };
  root.stat = (relPath) => {
    const node = findNode(relPath);
    const bytes = node?.files.get(relPath.split("/").at(-1));
    return bytes ? dec.decode(bytes) : null;
  };
  return root;
}

async function readText(root, relPath) {
  const file = await readOpfsFile(root, relPath);
  return file.text();
}

async function readBytes(root, relPath) {
  const file = await readOpfsFile(root, relPath);
  return new Uint8Array(await file.arrayBuffer());
}

async function isDir(root, relPath) {
  try {
    let dir = root;
    for (const part of relPath.split("/")) dir = await dir.getDirectoryHandle(part, { create: false });
    return true;
  } catch {
    return false;
  }
}

// --- transient OPFS retries, writable abort and verified activate ----------

function namedError(name, message = name) {
  const err = new Error(message);
  err.name = name;
  return err;
}

function readOnlyRoot(activeText, failures = []) {
  let attempts = 0;
  const dir = {
    async getFileHandle(name) {
      if (name !== "active.json") throw namedError("NotFoundError");
      return {
        async getFile() {
          const failure = failures[attempts] ?? (activeText === undefined ? "NotFoundError" : null);
          attempts += 1;
          if (failure) throw typeof failure === "string" ? namedError(failure) : failure;
          return { async text() { return activeText; } };
        },
      };
    },
  };
  return {
    get attempts() { return attempts; },
    async getDirectoryHandle(name) {
      if (name !== "d2") throw namedError("NotFoundError");
      return dir;
    },
  };
}

test("readActiveDetailed retries transient OPFS read errors and recovers", async () => {
  const pointer = { build: "dev", manifestHash: "h", gen: "g-1", at: 123 };
  for (const failure of ["NotReadableError", "NoModificationAllowedError", "InvalidStateError"]) {
    const root = readOnlyRoot(JSON.stringify(pointer), [failure, failure]);
    const detail = await opfs.readActiveDetailed(root, { delaysMs: [0, 0, 0] });
    assert.deepEqual(detail, { active: pointer, reason: "ok", errorName: null }, failure);
    assert.equal(root.attempts, 3, `${failure} retried twice then succeeded`);
  }

  const viaReadActive = readOnlyRoot(JSON.stringify(pointer), ["NotReadableError", "NotReadableError"]);
  assert.deepEqual(await readActive(viaReadActive, { delaysMs: [0, 0, 0] }), pointer);
  assert.equal(viaReadActive.attempts, 3);
});

test("readActiveDetailed classifies missing, invalid and exhausted read errors without extra retries", async () => {
  const missing = readOnlyRoot(undefined);
  assert.deepEqual(await opfs.readActiveDetailed(missing, { delaysMs: [0, 0, 0] }), {
    active: null,
    reason: "missing",
    errorName: null,
  });
  assert.equal(missing.attempts, 1);

  const corrupt = readOnlyRoot("{not json");
  assert.deepEqual(await opfs.readActiveDetailed(corrupt, { delaysMs: [0, 0, 0] }), {
    active: null,
    reason: "invalid",
    errorName: null,
  });
  assert.equal(corrupt.attempts, 1);

  const badSchema = readOnlyRoot(JSON.stringify({ build: "dev", manifestHash: "h", gen: "../evil", at: 1 }));
  assert.deepEqual(await opfs.readActiveDetailed(badSchema, { delaysMs: [0, 0, 0] }), {
    active: null,
    reason: "invalid",
    errorName: null,
  });
  assert.equal(badSchema.attempts, 1);

  const exhausted = readOnlyRoot(
    JSON.stringify({ build: "dev", manifestHash: "h", gen: "g-1", at: 1 }),
    ["NotReadableError", "NotReadableError", "NotReadableError", "NotReadableError", "NotReadableError"],
  );
  assert.deepEqual(await opfs.readActiveDetailed(exhausted, { delaysMs: [0, 0, 0] }), {
    active: null,
    reason: "read-error",
    errorName: "NotReadableError",
  });
  assert.equal(exhausted.attempts, 4, "transient read errors stop after 4 attempts");
});

function writableRoot({ writeFailures = [], closeFailures = [] } = {}) {
  const events = [];
  let writeAttempts = 0;
  let closeAttempts = 0;
  const files = new Map();
  const root = {
    files,
    events,
    get writeAttempts() { return writeAttempts; },
    get closeAttempts() { return closeAttempts; },
    async getDirectoryHandle() { return root; },
    async getFileHandle(name) {
      return {
        async createWritable() {
          return {
            async write(data) {
              writeAttempts += 1;
              events.push("write");
              const failure = writeFailures[writeAttempts - 1];
              if (failure) throw namedError(failure);
              files.set(name, data);
            },
            async close() {
              closeAttempts += 1;
              events.push("close");
              const failure = closeFailures[closeAttempts - 1];
              if (failure) throw namedError(failure);
            },
            async abort() {
              events.push("abort");
            },
          };
        },
      };
    },
  };
  return root;
}

test("writeOpfsFile aborts failed writables and retries transient write/close errors", async () => {
  const closeFailures = writableRoot({
    closeFailures: ["NoModificationAllowedError", "AbortError"],
  });
  await writeOpfsFile(closeFailures, "d2/g-1/a.json", "hello", { delaysMs: [0, 0, 0] });
  assert.equal(closeFailures.files.get("a.json"), "hello");
  assert.equal(closeFailures.closeAttempts, 3);
  assert.equal(closeFailures.events.filter((event) => event === "abort").length, 2);
  assert.equal(closeFailures.writeAttempts, 3);

  const writeFailures = writableRoot({
    writeFailures: ["InvalidStateError"],
  });
  await writeOpfsFile(writeFailures, "d2/g-1/a.json", "hello", { delaysMs: [0, 0, 0] });
  assert.equal(writeFailures.files.get("a.json"), "hello");
  assert.equal(writeFailures.writeAttempts, 2);
  assert.equal(writeFailures.closeAttempts, 1);
  assert.equal(writeFailures.events.filter((event) => event === "abort").length, 1);
});

test("writeOpfsFile does not retry deterministic write errors and always aborts the writable", async () => {
  for (const failure of ["NotFoundError", "TypeError", "RangeError", "QuotaExceededError"]) {
    const onWrite = writableRoot({ writeFailures: [failure] });
    await assert.rejects(
      () => writeOpfsFile(onWrite, "d2/g-1/a.json", "x", { delaysMs: [0, 0, 0] }),
      (err) => err.name === failure,
    );
    assert.equal(onWrite.writeAttempts, 1, `${failure} on write is not retried`);
    assert.equal(onWrite.events.filter((event) => event === "abort").length, 1);

    const onClose = writableRoot({ closeFailures: [failure] });
    await assert.rejects(
      () => writeOpfsFile(onClose, "d2/g-1/a.json", "x", { delaysMs: [0, 0, 0] }),
      (err) => err.name === failure,
    );
    assert.equal(onClose.closeAttempts, 1, `${failure} on close is not retried`);
    assert.equal(onClose.events.filter((event) => event === "abort").length, 1);
  }
});

test("writeOpfsFile flushes the sync access handle before close and retries transient lock errors", async () => {
  const events = [];
  let handleAttempts = 0;
  let failFirstClose = true;
  const root = {
    async getDirectoryHandle() { return root; },
    async getFileHandle() {
      return {
        async createSyncAccessHandle() {
          handleAttempts += 1;
          const attempt = handleAttempts;
          return {
            write(bytes) { events.push(`write:${attempt}`); return bytes.length; },
            truncate() { events.push(`truncate:${attempt}`); },
            flush() { events.push(`flush:${attempt}`); },
            close() {
              events.push(`close:${attempt}`);
              if (attempt === 1 && failFirstClose) {
                failFirstClose = false;
                throw namedError("NotReadableError");
              }
            },
          };
        },
      };
    },
  };
  await writeOpfsFile(root, "d2/g-1/a.json", "hello", { delaysMs: [0, 0, 0] });
  assert.equal(handleAttempts, 2);
  assert.deepEqual(events, [
    "write:1",
    "truncate:1",
    "flush:1",
    "close:1",
    "write:2",
    "truncate:2",
    "flush:2",
    "close:2",
  ]);
});

function withReadback(base, readback) {
  return {
    async getDirectoryHandle(name, opts = {}) {
      const dir = await base.getDirectoryHandle(name, opts);
      if (name !== "d2") return dir;
      return new Proxy(dir, {
        get(target, prop) {
          if (prop === "getFileHandle") {
            return async (file, fileOpts = {}) => {
              if (file === "active.json" && !fileOpts.create) {
                return {
                  async getFile() {
                    if (readback === null) throw namedError("NotFoundError");
                    if (readback instanceof Error) throw readback;
                    return { async text() { return readback; } };
                  },
                };
              }
              return target.getFileHandle(file, fileOpts);
            };
          }
          const value = target[prop];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    },
  };
}

test("activate verifies the written pointer before deleting older generations", async () => {
  const base = fakeRoot();
  const oldGen = await newGeneration(base);
  await writeOpfsFile(base, `${genPath(oldGen)}/items.json`, "old");
  await activate(base, { gen: oldGen, build: "b", manifestHash: "hold" });
  const newGen = await newGeneration(base);
  await writeOpfsFile(base, `${genPath(newGen)}/items.json`, "new");

  const mismatch = JSON.stringify({ build: "b", manifestHash: "wrong", gen: newGen, at: 1 });
  for (const readback of [null, mismatch]) {
    const root = withReadback(base, readback);
    await assert.rejects(
      () => activate(root, { gen: newGen, build: "b", manifestHash: "hnew" }),
      /verification/,
    );
    assert.equal(await isDir(base, genPath(oldGen)), true, "older generation kept when readback fails");
    assert.equal(await isDir(base, genPath(newGen)), true, "new generation kept when readback fails");
  }
});

test("activate succeeds when the readback matches gen and manifestHash", async () => {
  const base = fakeRoot();
  const gen = await newGeneration(base);
  await writeOpfsFile(base, `${genPath(gen)}/items.json`, "new");
  const pointer = await activate(base, { gen, build: "b", manifestHash: "hnew" });
  assert.equal((await readActive(base)).manifestHash, pointer.manifestHash);
});
