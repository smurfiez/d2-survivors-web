import test from "node:test";
import assert from "node:assert/strict";
import { encodeRun, decodeMessage, prepareWorkerSource } from "../shim/replay.worker.js";

test("run envelope round-trips", () => {
  const msg = { type: "run", job: { turns: [] }, publicDir: "/kit/public", d2Dir: "/d2", due: 123 };
  assert.deepEqual(decodeMessage(encodeRun(msg)), msg);
});

test("decodeMessage accepts structured-clone objects and validates shapes", () => {
  const msg = { type: "run", job: { id: "r1" }, publicDir: "/kit/public", d2Dir: "/d2", due: 99 };
  assert.deepEqual(decodeMessage({ ...msg }), msg);
  assert.deepEqual(decodeMessage(encodeRun({ ...msg, extra: "dropped" })), msg);

  assert.deepEqual(decodeMessage({ type: "progress", done: 3, total: 10 }), { type: "progress", done: 3, total: 10 });
  assert.deepEqual(decodeMessage({ type: "verdict", verdict: { ok: true } }), { type: "verdict", verdict: { ok: true } });
  assert.deepEqual(decodeMessage({ type: "error", message: "boom" }), { type: "error", message: "boom" });

  assert.throws(() => decodeMessage({ type: "other" }), /unknown message type/);
  assert.throws(() => decodeMessage(null), /must be an object/);
  assert.throws(() => decodeMessage({ type: "run", publicDir: "/kit/public", d2Dir: "/d2", due: 1 }), /needs a job/);
  assert.throws(() => encodeRun({ type: "verdict", verdict: {} }), /type must be "run"/);
});

test("prepareWorkerSource rewrites the kit module for blob import", () => {
  const source = [
    "import { createRequire as __kitRequire } from 'node:module'; const require = __kitRequire(import.meta.url);",
    'import { readFileSync } from "node:fs";',
    'import { pathToFileURL } from "node:url";',
    'import { setTimeout as delay } from "node:timers";',
    'const root = fileURLToPath(new URL("../..", import.meta.url));',
  ].join("\n");
  const out = prepareWorkerSource(source, { origin: "https://example.test", kitRoot: "/kit", urlShim: "blob:url-shim" });

  assert.match(out, /const __kitRequire = \(\) =>/);
  assert.ok(!out.includes("node:module"));
  assert.ok(!out.includes("node:fs"));
  assert.match(out, /from "https:\/\/example\.test\/shim\/node\/fs\.js"/);
  assert.match(out, /from "blob:url-shim"/);
  assert.match(out, /from "https:\/\/example\.test\/shim\/node\/timers\.js"/);
  assert.match(out, /new URL\("\.\.\/\.\.", "file:\/\/\/kit\/tools\/replay\/worker\.mjs"\)/);
  assert.ok(!out.includes("import.meta.url"));
});
