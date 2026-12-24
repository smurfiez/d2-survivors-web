import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync, deflateSync as nodeDeflateSync, deflateRawSync as nodeDeflateRawSync } from "node:zlib";
import { gunzipSync, inflateSync, deflateSync, inflateRawSync } from "../shim/node/zlib.js";
import { createHash } from "../shim/node/crypto.js";
import posix, { join as namedJoin, dirname, basename, extname, resolve, relative } from "../shim/node/path.js";
import { fileURLToPath, pathToFileURL } from "../shim/node/url.js";
import { createFs, setVfs, readFileSync as fsRead } from "../shim/node/fs.js";
import { createInterface } from "../shim/node/readline.js";
import { execFileSync, spawn } from "../shim/node/child_process.js";
import { availableParallelism } from "../shim/node/os.js";
import { parentPort, Worker } from "../shim/node/worker_threads.js";
import timers from "../shim/node/timers.js";

const utf8 = (bytes) => Buffer.from(bytes).toString("utf8");

test("zlib, crypto and path behave like their node counterparts", () => {
  const round = gunzipSync(gzipSync(Buffer.from("hello")));
  assert.equal(Buffer.from(round).toString(), "hello");
  assert.equal(createHash("md5").update("abc").digest("hex"), "900150983cd24fb0d6963f7d28e17f72");
  assert.equal(posix.join("/a", "../b"), "/b");
  assert.equal(posix.posix ? posix.posix.join("/a", "b") : undefined, "/a/b");
});

test("gunzip handles real gzip data and round-trips deflate/inflate", () => {
  const payload = new TextEncoder().encode("d2s replay kit. ".repeat(200));
  const gz = gzipSync(endianBuffer(payload));
  assert.equal(utf8(gunzipSync(gz)), utf8(payload));

  const deflated = deflateSync(payload);
  assert.equal(utf8(inflateSync(deflated)), utf8(payload));
  assert.equal(utf8(inflateSync(nodeDeflateSync(endianBuffer(payload)))), utf8(payload));
  assert.equal(utf8(gunzipSync(gzipSync(endianBuffer(payload)))), utf8(payload));

  const raw = nodeDeflateRawSync(endianBuffer(payload));
  assert.equal(utf8(inflateRawSync(raw)), utf8(payload));
});

function endianBuffer(bytes) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

test("createHash md5/sha1/sha256 vectors, chunked updates and encodings", () => {
  const vectors = [
    ["md5", "abc", "900150983cd24fb0d6963f7d28e17f72"],
    ["md5", "", "d41d8cd98f00b204e9800998ecf8427e"],
    ["sha1", "abc", "a9993e364706816aba3e25717850c26c9cd0d89d"],
    ["sha1", "", "da39a3ee5e6b4b0d3255bfef95601890afd80709"],
    ["sha256", "abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    ["sha256", "", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ];
  for (const [alg, input, expected] of vectors) {
    assert.equal(createHash(alg).update(input).digest("hex"), expected, `${alg} ${input}`);
  }
  // Chunked update + bytes input equals node.
  const h = createHash("sha256");
  h.update("a");
  h.update(new TextEncoder().encode("bc"));
  assert.equal(h.digest("hex"), vectors[4][2]);

  // base64 and raw output.
  const b64 = createHash("md5").update("abc").digest("base64");
  assert.equal(b64, Buffer.from("900150983cd24fb0d6963f7d28e17f72", "hex").toString("base64"));
  const raw = createHash("sha1").update("abc").digest();
  assert.ok(raw instanceof Uint8Array);
  assert.equal(Buffer.from(raw).toString("hex"), vectors[2][2]);

  assert.throws(() => createHash("sha512"), /unsupported hash algorithm/);
});

test("path posix helpers", () => {
  assert.equal(namedJoin("a", "b", "..", "c"), "a/c");
  assert.equal(namedJoin("/a", "../b"), "/b");
  assert.equal(resolve("/a/b", "../c"), "/a/c");
  assert.equal(dirname("/a/b/c.txt"), "/a/b");
  assert.equal(basename("/a/b/c.txt"), "c.txt");
  assert.equal(basename("/a/b/c.txt", ".txt"), "c");
  assert.equal(extname("/a/b/c.txt"), ".txt");
  assert.equal(relative("/a/b", "/a/c/d"), "../c/d");
  assert.equal(posix.sep, "/");
});

test("url fileURLToPath and pathToFileURL round-trip", () => {
  const u = pathToFileURL("/kit/tools/replay/worker.mjs");
  assert.equal(u.href, "file:///kit/tools/replay/worker.mjs");
  assert.equal(fileURLToPath(u), "/kit/tools/replay/worker.mjs");
  assert.equal(fileURLToPath("file:///a%20b/c"), "/a b/c");
  assert.equal(fileURLToPath(new URL("../..", u)), "/kit/");
  assert.throws(() => fileURLToPath("https://example.com/x"), /not a file URL/);
});

function fakeVfs() {
  const files = new Map([
    ["/kit.json", new TextEncoder().encode('{"build":"b"}')],
    ["/tools/replay/worker.mjs", new TextEncoder().encode("export {};")],
  ]);
  const dirs = new Set(["/", "/tools", "/tools/replay"]);
  return {
    readFileSync(p) {
      if (!files.has(p)) throw new Error(`ENOENT: ${p}`);
      return files.get(p);
    },
    existsSync(p) {
      return files.has(p) || dirs.has(p);
    },
    readdirSync(p) {
      if (p === "/tools/replay") return ["worker.mjs"];
      if (p === "/tools") return ["replay"];
      if (p === "/") return ["kit.json", "tools"];
      throw new Error(`ENOENT: ${p}`);
    },
    statSync(p) {
      if (files.has(p)) return { isFile: () => true, isDirectory: () => false, size: files.get(p).length };
      if (dirs.has(p)) return { isFile: () => false, isDirectory: () => true, size: 0 };
      throw new Error(`ENOENT: ${p}`);
    },
  };
}

test("createFs serves the VFS subset over a fake vfs", () => {
  const fs = createFs(fakeVfs());
  assert.equal(new TextDecoder().decode(fs.readFileSync("/kit.json")), '{"build":"b"}');
  assert.equal(fs.readFileSync("/kit.json", "utf8"), '{"build":"b"}');
  assert.equal(fs.readFileSync("/kit.json", { encoding: "utf8" }), '{"build":"b"}');
  assert.equal(fs.existsSync("/kit.json"), true);
  assert.equal(fs.existsSync("/nope"), false);
  assert.deepEqual(fs.readdirSync("/tools/replay"), ["worker.mjs"]);
  const st = fs.statSync("/kit.json");
  assert.equal(st.isFile(), true);
  assert.equal(st.isDirectory(), false);
  assert.equal(st.size, 13);
  assert.equal(fs.statSync("/tools/replay").isDirectory(), true);
  assert.throws(() => fs.readFileSync("/nope"), /ENOENT/);

  // Named exports delegate to the installed VFS.
  setVfs(fakeVfs());
  assert.equal(fsRead("/kit.json", "utf8"), '{"build":"b"}');
});

test("os, timers, worker_threads and stubs", async () => {
  assert.equal(typeof availableParallelism(), "number");
  assert.ok(availableParallelism() >= 1);
  assert.equal(typeof timers.setTimeout, "function");
  assert.equal(typeof timers.setImmediate, "function");
  const seen = [];
  await new Promise((resolve) => timers.setTimeout(() => { seen.push(1); resolve(); }, 0));
  assert.deepEqual(seen, [1]);

  assert.equal(typeof parentPort.on, "function");
  assert.equal(typeof parentPort.postMessage, "function");
  assert.equal(typeof Worker, "function");

  assert.throws(() => createInterface({}), /not available in the browser/);
  assert.throws(() => execFileSync("git", []), /not available in the browser/);
  assert.throws(() => spawn("x"), /not available in the browser/);
});
