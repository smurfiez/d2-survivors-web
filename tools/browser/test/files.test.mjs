import test from "node:test";
import assert from "node:assert/strict";
import {
  buildManifest,
  verifyArchive,
  chooseDataSource,
  isAssetPath,
  exportArchive,
  importArchive,
} from "../shim/files.js";

const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);

test("manifest is order-independent and verifies", async () => {
  const a = new Map([
    ["b.json", enc("b")],
    ["a.json", enc("a")],
  ]);
  const b = new Map([
    ["a.json", enc("a")],
    ["b.json", enc("b")],
  ]);
  const ma = await buildManifest(a);
  const mb = await buildManifest(b);
  assert.equal(ma.hash, mb.hash);
  assert.equal(await verifyArchive(ma, a), true);
  assert.equal(await verifyArchive(ma, new Map([["b.json", enc("x")]])), false);
});

test("manifest entries carry path, size and sha256", async () => {
  const m = await buildManifest(new Map([["d2/a.bin", new Uint8Array([1, 2, 3])]]));
  assert.equal(m.entries.length, 1);
  assert.equal(m.entries[0].path, "d2/a.bin");
  assert.equal(m.entries[0].size, 3);
  assert.match(m.entries[0].sha256, /^[0-9a-f]{64}$/);
  // sha256 of bytes [1,2,3] is known: 039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81
  assert.equal(
    m.entries[0].sha256,
    "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
  );
});

test("verifyArchive rejects tampered manifest and missing files", async () => {
  const files = new Map([
    ["a.png", enc("pngdata")],
    ["b.json", enc("{}")],
  ]);
  const m = await buildManifest(files);
  assert.equal(await verifyArchive(m, files), true);
  assert.equal(await verifyArchive(m, new Map([["a.png", enc("pngdata")]])), false);
  assert.equal(
    await verifyArchive({ entries: m.entries, hash: "0".repeat(64) }, files),
    false,
  );
  assert.equal(
    await verifyArchive({ entries: m.entries.map((e) => ({ ...e, size: 999 })), hash: m.hash }, files),
    false,
  );
  assert.equal(await verifyArchive(null, files), false);
});

test("local data always wins", () => {
  assert.equal(chooseDataSource({ manifestHash: "l" }, { manifestHash: "a" }), "local");
  assert.equal(chooseDataSource({ manifestHash: "l" }, null), "local");
  assert.equal(chooseDataSource(null, { manifestHash: "a" }), "account");
  assert.equal(chooseDataSource(null, null), "none");
});

test("isAssetPath excludes JSONs case-insensitively", () => {
  assert.equal(isAssetPath("d2/a.bin"), true);
  assert.equal(isAssetPath("d2/a.png"), true);
  assert.equal(isAssetPath("d2/a.json"), false);
  assert.equal(isAssetPath("d2/A.JSON"), false);
  assert.equal(isAssetPath("json"), true);
  assert.equal(isAssetPath("d2/json/!"), true);
});

test("export/import archive round-trips assets only", async () => {
  const files = new Map([
    ["d2/a.png", new Uint8Array([9, 8, 7])],
    ["d2/b.bin", new Uint8Array([1, 2, 3, 4])],
    ["d2/data.json", enc('{"x":1}')],
    ["d2/nested/DE.JSON", enc("{}")],
  ]);
  const archive = exportArchive(files);
  assert.ok(archive instanceof Uint8Array);
  const imported = await importArchive(archive);
  assert.equal(imported.size, 2);
  assert.equal(imported.has("d2/data.json"), false);
  assert.equal(imported.has("d2/nested/DE.JSON"), false);
  assert.deepEqual([...imported.get("d2/a.png")], [9, 8, 7]);
  assert.deepEqual([...imported.get("d2/b.bin")], [1, 2, 3, 4]);
  assert.equal(dec(imported.get("d2/a.png")), dec(files.get("d2/a.png")));
});

test("empty asset set exports and imports empty", async () => {
  const archive = exportArchive(new Map([["d2/x.json", enc("{}")]]));
  assert.equal((await importArchive(archive)).size, 0);
});
