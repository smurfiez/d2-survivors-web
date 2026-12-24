import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeRun,
  decodeMessage,
  prepareWorkerSource,
  kitAssetUrl,
  fetchKitSource,
  KIT_FILES,
  KIT_WORKER_PATH,
} from "../shim/replay.worker.js";

test("run envelope round-trips", () => {
  const msg = { type: "run", job: { turns: [] }, publicDir: "/kit/public", d2Dir: "/d2", due: 123 };
  assert.deepEqual(decodeMessage(encodeRun(msg)), msg);
});

test("run envelope preserves the blinded job and optional kitId", () => {
  const blindedJob = {
    id: "lease-1",
    run: "lease-1",
    build: "20261222.1",
    acts: [{ n: 1, seed: 7, header: null, tail: [] }],
    batches: [{ n: 1, act: 1, from: 0, count: 30, turns: "", blind: true }],
    sumsAt: [30, 45],
  };
  const msg = {
    type: "run",
    job: blindedJob,
    publicDir: "/kit/public",
    d2Dir: "/d2",
    due: 99,
    kitId: "20261222.1-64d7f79a4-3165e2c388eb",
  };
  const decoded = decodeMessage(encodeRun(msg));
  assert.deepEqual(decoded, msg);
  assert.deepEqual(decoded.job.sumsAt, [30, 45]);
  assert.equal(decoded.job.batches[0].blind, true);
  assert.throws(
    () => decodeMessage({ ...msg, kitId: 42 }),
    /kitId must be a string/,
  );
});

test("decodeMessage accepts structured-clone objects and validates shapes", () => {
  const msg = { type: "run", job: { id: "r1" }, publicDir: "/kit/public", d2Dir: "/d2", due: 99 };
  assert.deepEqual(decodeMessage({ ...msg }), msg);
  assert.deepEqual(decodeMessage(encodeRun({ ...msg, extra: "dropped" })), msg);

  assert.deepEqual(decodeMessage({ type: "progress", done: 3, total: 10 }), { type: "progress", done: 3, total: 10 });
  assert.deepEqual(decodeMessage({ type: "verdict", verdict: { ok: true } }), { type: "verdict", verdict: { ok: true } });
  assert.deepEqual(decodeMessage({ type: "timeout", message: "past due" }), { type: "timeout", message: "past due" });
  assert.deepEqual(decodeMessage({ type: "timeout" }), { type: "timeout", message: "" });
  assert.deepEqual(decodeMessage({ type: "error", message: "boom" }), { type: "error", message: "boom" });

  assert.throws(() => decodeMessage({ type: "other" }), /unknown message type/);
  assert.throws(() => decodeMessage(null), /must be an object/);
  assert.throws(() => decodeMessage({ type: "run", publicDir: "/kit/public", d2Dir: "/d2", due: 1 }), /needs a job/);
  assert.throws(() => encodeRun({ type: "verdict", verdict: {} }), /type must be "run"/);
});

test("kitAssetUrl appends a version query only when a kit id is present", () => {
  assert.equal(kitAssetUrl("/kit/modules.json.gz", "kit-1"), "/kit/modules.json.gz?v=kit-1");
  assert.equal(kitAssetUrl("/kit/modules.json.gz?v=old", "a b"), "/kit/modules.json.gz?v=old&v=a%20b");
  assert.equal(kitAssetUrl("/kit/modules.json.gz", ""), "/kit/modules.json.gz");
  assert.equal(kitAssetUrl("/kit/modules.json.gz", null), "/kit/modules.json.gz");
  assert.equal(kitAssetUrl(`/kit/${KIT_WORKER_PATH}`, "  kid  "), `/kit/${KIT_WORKER_PATH}?v=kid`);
});

test("fetchKitSource cache-busts every /kit/ file and the kit worker", async () => {
  const calls = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url.includes(KIT_WORKER_PATH)) {
      return { ok: true, status: 200, text: async () => "export const kit = 1;" };
    }
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  try {
    const { files, source } = await fetchKitSource("/kit", "20261222.1-abc");
    assert.equal(source, "export const kit = 1;");
    assert.equal(files.size, KIT_FILES.length + 1);
    assert.equal(calls.length, KIT_FILES.length + 1);
    for (const url of calls) assert.match(url, /\?v=20261222\.1-abc$/);
    assert.ok(calls.includes(`/kit/modules.json.gz?v=20261222.1-abc`));
    assert.ok(calls.includes(`/kit/${KIT_WORKER_PATH}?v=20261222.1-abc`));

    calls.length = 0;
    await fetchKitSource("/kit");
    for (const url of calls) assert.equal(url.includes("?"), false);
  } finally {
    globalThis.fetch = previous;
  }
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
