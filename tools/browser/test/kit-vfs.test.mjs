import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { parseKitPack, createVfs } from "../shim/kit-vfs.js";

function packKit(build, files) {
  const table = {};
  for (const [path, bytes] of Object.entries(files)) {
    table[path] = Buffer.from(bytes).toString("base64");
  }
  const pack = { format: "d2s-replay-kit/1", build, files: table };
  return gzipSync(Buffer.from(JSON.stringify(pack)));
}

const KIT_JSON = Buffer.from(JSON.stringify({ build: "20261222.1", commit: "64d7f79a4", modules: 471 }));
const WORKER_MJS = Buffer.from("export function verify(job) { return { ok: true }; }\n".repeat(50));
const WORKER_CJS = Buffer.from("'use strict';\n");
const MODULES = gzipSync(Buffer.from(JSON.stringify({ modules: {} })));

function fixturePack(overrides = {}) {
  return packKit("20261222.1", {
    "kit.json": KIT_JSON,
    "modules.json.gz": MODULES,
    "tools/replay/worker.cjs": WORKER_CJS,
    "tools/replay/worker.mjs": WORKER_MJS,
    "tools/replay/sim.json": Buffer.from('{"commit":"64d7f79a4"}'),
    ...overrides,
  });
}

test("parseKitPack round-trips the header and file table", () => {
  const kit = parseKitPack(fixturePack());
  assert.equal(kit.format, "d2s-replay-kit/1");
  assert.equal(kit.build, "20261222.1");
  assert.ok(kit.files instanceof Map);
  assert.deepEqual(kit.files.get("kit.json"), new Uint8Array(KIT_JSON));
  assert.deepEqual(kit.files.get("tools/replay/worker.mjs"), new Uint8Array(WORKER_MJS));
  assert.deepEqual(kit.files.get("tools/replay/sim.json"), new Uint8Array(Buffer.from('{"commit":"64d7f79a4"}')));
});

test("parseKitPack handles stored and fixed-huffman deflate blocks", () => {
  // Incompressible-ish payload for stored blocks and a tiny fixed payload.
  const random = Buffer.alloc(5000);
  let seed = 12345;
  for (let i = 0; i < random.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    random[i] = seed & 0xff;
  }
  const pack = packKit("dev", {
    "kit.json": Buffer.from(JSON.stringify({ build: "dev" })),
    "modules.json.gz": MODULES,
    "tools/replay/worker.cjs": WORKER_CJS,
    "blob.bin": random,
  });
  const kit = parseKitPack(pack);
  assert.equal(kit.build, "dev");
  assert.deepEqual(kit.files.get("blob.bin"), new Uint8Array(random));
});

test("parseKitPack rejects a bad header with the game's message", () => {
  const badFormat = gzipSync(Buffer.from(JSON.stringify({ format: "something-else/1", build: "dev", files: {} })));
  assert.throws(() => parseKitPack(badFormat), /not a replay kit/);
  const badBuild = gzipSync(Buffer.from(JSON.stringify({ format: "d2s-replay-kit/1", build: "nope", files: {} })));
  assert.throws(() => parseKitPack(badBuild), /not a replay kit/);
  assert.throws(() => parseKitPack(gzipSync(Buffer.from("not json"))), SyntaxError);
});

test("parseKitPack rejects paths that leave the kit folder", () => {
  assert.throws(
    () => parseKitPack(fixturePack({ "../evil.js": Buffer.from("x") })),
    /leaves its folder/
  );
  assert.throws(() => parseKitPack(fixturePack({ "/abs.js": Buffer.from("x") })), /leaves its folder/);
});

test("parseKitPack rejects a kit.json build mismatch", () => {
  assert.throws(
    () => parseKitPack(fixturePack({ "kit.json": Buffer.from(JSON.stringify({ build: "20261201.1" })) })),
    /kit says build 20261222\.1/
  );
});

test("createVfs serves reads, listings and stats from the parsed files", () => {
  const kit = parseKitPack(fixturePack());
  const vfs = createVfs(kit.files);
  assert.deepEqual(vfs.readFileSync("/kit.json"), new Uint8Array(KIT_JSON));
  assert.deepEqual(vfs.readFileSync("tools/./replay/../replay/sim.json"), new Uint8Array(Buffer.from('{"commit":"64d7f79a4"}')));
  assert.equal(vfs.existsSync("/kit.json"), true);
  assert.equal(vfs.existsSync("/tools/replay/worker.mjs"), true);
  assert.equal(vfs.existsSync("/tools/replay"), true);
  assert.equal(vfs.existsSync("/missing"), false);
  assert.deepEqual(vfs.readdirSync("/tools/replay"), ["sim.json", "worker.cjs", "worker.mjs"]);
  assert.deepEqual(vfs.readdirSync("/tools/replay/"), ["sim.json", "worker.cjs", "worker.mjs"]);
  assert.deepEqual(vfs.readdirSync("/"), ["kit.json", "modules.json.gz", "tools"]);
  const stat = vfs.statSync("/kit.json");
  assert.equal(stat.isFile(), true);
  assert.equal(stat.isDirectory(), false);
  assert.equal(stat.size, KIT_JSON.length);
  const dirStat = vfs.statSync("/tools/replay");
  assert.equal(dirStat.isFile(), false);
  assert.equal(dirStat.isDirectory(), true);
  assert.throws(() => vfs.readFileSync("/nope"), /ENOENT/);
  assert.throws(() => vfs.readFileSync("/tools"), /EISDIR/);
  assert.throws(() => vfs.readdirSync("/kit.json"), /ENOTDIR/);
});

test("createVfs normalizes leading-slash keys and handles an empty map", () => {
  const vfs = createVfs(new Map([["/a/b.txt", new Uint8Array([1, 2, 3])]]));
  assert.deepEqual(vfs.readFileSync("/a/b.txt"), new Uint8Array([1, 2, 3]));
  assert.deepEqual(vfs.readdirSync("/a"), ["b.txt"]);
  const empty = createVfs(new Map());
  assert.equal(empty.existsSync("/"), true);
  assert.deepEqual(empty.readdirSync("/"), []);
  assert.equal(empty.statSync("/").isDirectory(), true);
});
