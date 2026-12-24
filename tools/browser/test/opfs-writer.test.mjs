import test from "node:test";
import assert from "node:assert/strict";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();
const dec = new TextDecoder();
const GEN = "g-1000";

test("writes nested files under d2/<gen> and overwrites with truncation", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root, GEN);
  await w.writeFile("a/b.txt", enc.encode("hello"));
  await w.writeFile("a/b.txt", enc.encode("hi"));
  assert.equal(dec.decode(root.files.get(`d2/${GEN}/a/b.txt`)), "hi");
  assert.equal(root.files.has("a/b.txt"), false);
  assert.deepEqual(await w.readdir("a"), ["b.txt"]);
  assert.equal(root.files.has("d2/active.json"), false);
});

test("mkdir, exists and readdir are scoped to the generation", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root, GEN);
  assert.equal(await w.exists(""), false);
  await w.mkdir("x/y/z");
  assert.equal(await w.exists(""), true);
  assert.equal(await w.exists("x/y/z"), true);
  assert.equal(await w.exists("x/y/missing"), false);
  await w.writeFile("x/y/f.bin", new Uint8Array([1, 2, 3, 4]));
  assert.equal(await w.exists("x/y/f.bin"), true);
  assert.deepEqual(await w.readdir("x/y"), ["f.bin", "z"]);
  assert.deepEqual(await w.readdir("x/y/z"), []);
  assert.deepEqual(root.files.get(`d2/${GEN}/x/y/f.bin`), new Uint8Array([1, 2, 3, 4]));

  const other = createOpfsWriter(root, "g-2000");
  assert.equal(await other.exists(""), false);
  assert.equal(await other.exists("x/y/f.bin"), false);
  await assert.rejects(() => other.readdir("x"), { name: "NotFoundError" });
});

test("empty write truncates an existing file", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root, GEN);
  await w.writeFile("f", new Uint8Array([1, 2, 3]));
  await w.writeFile("f", new Uint8Array(0));
  assert.equal(root.files.get(`d2/${GEN}/f`).length, 0);
});

test("rejects path traversal and unsafe paths", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root, GEN);
  await assert.rejects(() => w.writeFile("../escape", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("a/../../escape", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.mkdir("../escape"), RangeError);
  await assert.rejects(() => w.exists("a/../b"), RangeError);
  await assert.rejects(() => w.readdir("/d2"), RangeError);
  await assert.rejects(() => w.writeFile("/abs", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("a\\b", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("a\0b", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("a//b", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("./a", new Uint8Array([1])), RangeError);
  await assert.rejects(() => w.writeFile("", new Uint8Array([1])), RangeError);
  assert.equal(root.files.size, 0);
});

test("requires a valid generation name", () => {
  const root = fakeDirHandle();
  assert.throws(() => createOpfsWriter(root), TypeError);
  assert.throws(() => createOpfsWriter(root, ""), TypeError);
  assert.throws(() => createOpfsWriter(root, 42), TypeError);
  assert.throws(() => createOpfsWriter(root, "../g"), RangeError);
  assert.throws(() => createOpfsWriter(root, "a/b"), RangeError);
  assert.throws(() => createOpfsWriter(root, "g\\x"), RangeError);
  assert.throws(() => createOpfsWriter(root, "g-1\0"), RangeError);
  assert.throws(() => createOpfsWriter(root, "active.json"), RangeError);
  assert.equal(root.files.size, 0);
  assert.equal(root.dirs.size, 1);
});

function failingOn(root, badName) {
  const wrap = (handle) =>
    new Proxy(handle, {
      get(target, prop) {
        if (prop === "getDirectoryHandle") {
          return async (name, opts) => wrap(await target.getDirectoryHandle(name, opts));
        }
        if (prop === "getFileHandle") {
          return async (name, opts) => {
            if (name === badName) {
              const err = new Error("disk full");
              err.name = "QuotaExceededError";
              throw err;
            }
            return wrap(await target.getFileHandle(name, opts));
          };
        }
        const value = target[prop];
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  return wrap(root);
}

test("failed run leaves previous active.json and old generation unchanged", async () => {
  const root = fakeDirHandle();
  const pointer = { build: "b1", manifestHash: "hash-old", gen: "g-old", at: 123 };
  const pointerBytes = enc.encode(JSON.stringify(pointer));
  root.files.set("d2/active.json", pointerBytes);
  root.dirs.add("d2");
  root.files.set("d2/g-old/keep.txt", enc.encode("old-data"));
  root.dirs.add("d2/g-old");

  const w = createOpfsWriter(failingOn(root, "fail.bin"), "g-new");
  await w.writeFile("partial.bin", enc.encode("partial"));
  await assert.rejects(() => w.writeFile("fail.bin", enc.encode("boom")), /disk full/);

  assert.deepEqual(root.files.get("d2/active.json"), pointerBytes);
  assert.deepEqual(JSON.parse(dec.decode(root.files.get("d2/active.json"))), pointer);
  assert.equal(dec.decode(root.files.get("d2/g-old/keep.txt")), "old-data");
  assert.equal(root.files.has("d2/g-new/active.json"), false);
  assert.equal(dec.decode(root.files.get("d2/g-new/partial.bin")), "partial");

  // A run that hits a traversal failure likewise leaves the pointer untouched.
  await assert.rejects(() => w.writeFile("../escape", new Uint8Array([1])), RangeError);
  assert.deepEqual(root.files.get("d2/active.json"), pointerBytes);
});
