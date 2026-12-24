import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync, deflateSync as nodeDeflateSync, deflateRawSync as nodeDeflateRawSync } from "node:zlib";
import { gunzipSync, inflateSync, deflateSync, inflateRawSync } from "../shim/node/zlib.js";
import { createHash } from "../shim/node/crypto.js";
import posix, { join as namedJoin, dirname, basename, extname, resolve, relative } from "../shim/node/path.js";
import { fileURLToPath, pathToFileURL } from "../shim/node/url.js";
import fsDefault, {
  createFs,
  setVfs,
  readFileSync as fsRead,
  openSync,
  readSync,
  closeSync,
  writeFileSync,
  appendFileSync,
  existsSync as fsExists,
  statSync as fsStat,
} from "../shim/node/fs.js";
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

test("fs shim exposes the fd and write API on named, default and createFs objects", () => {
  const names = ["readFileSync", "existsSync", "readdirSync", "statSync", "openSync", "readSync", "closeSync", "writeFileSync", "appendFileSync"];
  for (const name of names) assert.equal(typeof fsDefault[name], "function", `default.${name}`);
  assert.equal(typeof openSync, "function");
  assert.equal(typeof readSync, "function");
  assert.equal(typeof closeSync, "function");
  assert.equal(typeof writeFileSync, "function");
  assert.equal(typeof appendFileSync, "function");
  assert.equal(typeof fsExists, "function");
  assert.equal(typeof fsStat, "function");
  const inst = createFs(fakeVfs());
  for (const name of names) assert.equal(typeof inst[name], "function", `createFs.${name}`);
});

test("fs openSync/readSync/closeSync read bytes at explicit and tracked positions", () => {
  setVfs(null);
  const p = "/tmp/fs-shim-fd.bin";
  writeFileSync(p, Uint8Array.from({ length: 10 }, (_, i) => 65 + i));
  const fd = openSync(p, "r");

  const head = new Uint8Array(4);
  assert.equal(readSync(fd, head, 0, 4, 0), 4);
  assert.deepEqual([...head], [65, 66, 67, 68]);
  assert.equal(readSync(fd, head, 0, 4, 5), 4);
  assert.deepEqual([...head], [70, 71, 72, 73]);

  // position null/undefined uses and advances the fd position (still 0).
  const buf = new Uint8Array(8);
  assert.equal(readSync(fd, buf, 2, 3), 3);
  assert.equal(buf[0], 0);
  assert.deepEqual([...buf.slice(2, 5)], [65, 66, 67]);
  assert.equal(readSync(fd, buf, 0, 4, null), 4);
  assert.deepEqual([...buf.slice(0, 4)], [68, 69, 70, 71]);
  assert.equal(readSync(fd, buf, 0, 4, 100), 0);

  // Default flags, Buffer target (Node Buffer is a Uint8Array view), short read.
  const fd2 = openSync(p);
  const nodeHead = Buffer.alloc(24);
  assert.equal(readSync(fd2, nodeHead, 0, 24, 0), 10);
  assert.equal(nodeHead[0], 65);
  assert.equal(nodeHead[9], 74);
  assert.equal(nodeHead[10], 0);

  // Short buffer limit holds at EOF and ArrayBuffer targets work.
  const ab = new ArrayBuffer(8);
  assert.equal(readSync(fd2, ab, 0, 8, 6), 4);
  assert.deepEqual([...new Uint8Array(ab)], [71, 72, 73, 74, 0, 0, 0, 0]);

  closeSync(fd);
  closeSync(fd2);
  assert.throws(() => readSync(fd, new Uint8Array(1), 0, 1, 0), /EBADF|bad file descriptor|unknown/);
  assert.throws(() => closeSync(fd), /EBADF|bad file descriptor|unknown/);
});

test("fs writeFileSync/appendFileSync keep an in-memory overlay without needing a VFS", () => {
  setVfs(null);
  const p = "/tmp/fs-shim-write.txt";
  writeFileSync(p, "hello");
  assert.equal(fsRead(p, "utf8"), "hello");
  assert.equal(fsRead(p, { encoding: "utf-8" }), "hello");
  assert.equal(new TextDecoder().decode(fsRead(p)), "hello");

  appendFileSync(p, " world");
  assert.equal(fsRead(p, "utf8"), "hello world");
  appendFileSync(p, new TextEncoder().encode("!"), "utf8");
  assert.equal(fsRead(p, "utf8"), "hello world!");
  writeFileSync(p, "reset", { encoding: "utf8" });
  assert.equal(fsRead(p, "utf8"), "reset");

  // Bytes are copied on write and not appended to on overwrite.
  const src = new Uint8Array([10, 20, 30]);
  writeFileSync(p, src);
  src[0] = 99;
  assert.deepEqual([...fsRead(p)], [10, 20, 30]);
  writeFileSync(p, Uint8Array.from([0, 1, 2, 255]));
  assert.deepEqual([...fsRead(p)], [0, 1, 2, 255]);

  assert.throws(() => writeFileSync(p, "x", "hex"), /unsupported encoding/);
  assert.throws(() => appendFileSync(p, "x", { encoding: "latin1" }), /unsupported encoding/);

  // append on a missing file creates it.
  const missing = "/tmp/fs-shim-append-missing.txt";
  setVfs(null);
  appendFileSync(missing, "first");
  assert.equal(fsRead(missing, "utf8"), "first");
  assert.equal(fsExists(missing), true);
  appendFileSync(missing, "second");
  assert.equal(fsRead(missing, "utf8"), "firstsecond");
});

test("fs overlay wins over the VFS while untouched VFS files still read", () => {
  setVfs(fakeVfs());
  assert.equal(fsExists("/kit.json"), true);
  assert.equal(fsRead("/kit.json", "utf8"), '{"build":"b"}');

  writeFileSync("/kit.json", '{"build":"overlay"}');
  assert.equal(fsRead("/kit.json", "utf8"), '{"build":"overlay"}');
  assert.equal(fsExists("/kit.json"), true);
  appendFileSync("/kit.json", "!");
  assert.equal(fsRead("/kit.json", "utf8"), '{"build":"overlay"}!');
  assert.equal(fsStat("/kit.json").size, new TextEncoder().encode('{"build":"overlay"}!').length);

  const fd = openSync("/kit.json", "r");
  const buf = new Uint8Array(7);
  assert.equal(readSync(fd, buf, 0, 7, 0), 7);
  assert.equal(new TextDecoder().decode(buf), '{"build');
  closeSync(fd);

  const vfsFd = openSync("/tools/replay/worker.mjs", "r");
  const vb = new Uint8Array(8);
  assert.equal(readSync(vfsFd, vb, 0, 8, 0), 8);
  assert.equal(new TextDecoder().decode(vb), "export {");
  closeSync(vfsFd);

  // createFs's own fd table and VFS also consult the overlay first.
  const inst = createFs(fakeVfs());
  assert.equal(inst.readFileSync("/kit.json", "utf8"), '{"build":"overlay"}!');
  const instFd = inst.openSync("/tools/replay/worker.mjs", "r");
  const ib = new Uint8Array(8);
  assert.equal(inst.readSync(instFd, ib, 0, 8, 0), 8);
  assert.equal(new TextDecoder().decode(ib), "export {");
  inst.closeSync(instFd);
  assert.throws(() => inst.readSync(instFd, ib, 0, 8, 0), /EBADF|bad file descriptor|unknown/);
  setVfs(null);
});

test("fs unknown fds and unsupported open flags throw clear errors", () => {
  setVfs(null);
  assert.throws(() => readSync(999, new Uint8Array(4), 0, 4, 0), /EBADF|bad file descriptor|unknown/);
  assert.throws(() => closeSync(999), /EBADF|bad file descriptor|unknown/);
  assert.throws(() => openSync("/tmp/fs-shim-flags", "w"), /not supported|read-only/);
  assert.throws(() => openSync("/tmp/fs-shim-flags", "r+"), /not supported|read-only/);
});
