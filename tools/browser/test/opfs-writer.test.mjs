import test from "node:test";
import assert from "node:assert/strict";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

test("writes nested files and overwrites with truncation", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root);
  await w.writeFile("a/b.txt", new TextEncoder().encode("hello"));
  await w.writeFile("a/b.txt", new TextEncoder().encode("hi"));
  assert.equal(new TextDecoder().decode(root.files.get("a/b.txt")), "hi");
  assert.deepEqual(await w.readdir("a"), ["b.txt"]);
});

test("mkdir, exists and readdir", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root);
  await w.mkdir("x/y/z");
  assert.equal(await w.exists("x/y/z"), true);
  assert.equal(await w.exists("x/y/missing"), false);
  await w.writeFile("x/y/f.bin", new Uint8Array([1, 2, 3, 4]));
  assert.equal(await w.exists("x/y/f.bin"), true);
  assert.deepEqual(await w.readdir("x/y"), ["f.bin", "z"]);
  assert.deepEqual(await w.readdir("x/y/z"), []);
  assert.equal(new TextDecoder().decode(root.files.get("x/y/f.bin")), "\u0001\u0002\u0003\u0004");
});

test("empty write truncates an existing file", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root);
  await w.writeFile("f", new Uint8Array([1, 2, 3]));
  await w.writeFile("f", new Uint8Array(0));
  assert.equal(root.files.get("f").length, 0);
});

test("rejects path traversal", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root);
  await assert.rejects(() => w.writeFile("../escape", new Uint8Array([1])), RangeError);
});
