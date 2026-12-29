import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import {
  PACK_FILE_NAME,
  QuotaGateWorker,
  SYNC_CODE_ALPHABET,
  SYNC_CODE_LENGTH,
  SYNC_FALLBACK_TIMEOUT_MS,
  addHomeSteps,
  checkQuota,
  downloadPackFile,
  formatMB,
  formatProgress,
  importZipFile,
  isQuotaError,
  isPlayOnMobileEntry,
  lanPermissionSupported,
  isStandalone,
  isValidRoomCode,
  normalizeRoomCode,
  parseSyncParams,
  progressPercent,
  quotaDecision,
  quotaFailureMessage,
  resolveApiBase,
  resolveSignalUrl,
  syncShareUrl,
} from "../shim/sync.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const shimDir = path.resolve(here, "../shim");
const readShim = (name) => fs.readFileSync(path.join(shimDir, name), "utf8");
const MB = 1024 * 1024;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// ---------------------------------------------------------------------------
// URL routing helper
// ---------------------------------------------------------------------------

test("parseSyncParams: desktop default and explicit send", () => {
  assert.deepEqual(parseSyncParams(""), {
    mode: "send",
    room: null,
    sync: null,
    error: null,
    modeParam: null,
  });
  assert.equal(parseSyncParams("?mode=send").mode, "send");
  assert.equal(parseSyncParams("mode=send").mode, "send");
  assert.equal(parseSyncParams(new URLSearchParams("mode=send")).mode, "send");
  // mode=send wins over sync and does not expose a room.
  const sendWithSync = parseSyncParams("?sync=ABC234&mode=send");
  assert.equal(sendWithSync.mode, "send");
  assert.equal(sendWithSync.room, null);
  assert.equal(sendWithSync.error, null);
});

test("parseSyncParams: ?sync=XXXXXX lands in receiving mode automatically", () => {
  for (const search of ["?sync=ABC234", "?sync=abc234", "?sync=%20abc234%20", "sync=abc234"]) {
    const parsed = parseSyncParams(search);
    assert.equal(parsed.mode, "receive", search);
    assert.equal(parsed.room, "ABC234", search);
    assert.equal(parsed.error, null, search);
  }
  // All alphabet characters are valid; lowercase normalizes up.
  const all = SYNC_CODE_ALPHABET.slice(0, SYNC_CODE_LENGTH);
  assert.equal(parseSyncParams(`?sync=${all.toLowerCase()}`).room, all);
  assert.equal(SYNC_CODE_LENGTH, 6);
});

test("parseSyncParams: invalid or empty codes flag invalid-code", () => {
  for (const search of [
    "?sync=",
    "?sync=ABC",
    "?sync=ABC2345",
    "?sync=ABC23!",
    "?sync=AAAAA0",
    "?sync=AAAAA1",
    "?sync=AAAAAI",
    "?sync=AAAAAO",
  ]) {
    const parsed = parseSyncParams(search);
    assert.equal(parsed.mode, "receive", search);
    assert.equal(parsed.room, null, search);
    assert.equal(parsed.error, "invalid-code", search);
  }
});

test("parseSyncParams: ?mode=receive with and without a code", () => {
  const plain = parseSyncParams("?mode=receive");
  assert.deepEqual(plain, {
    mode: "receive",
    room: null,
    sync: null,
    error: null,
    modeParam: "receive",
  });
  const withCode = parseSyncParams("?mode=receive&sync=xyz789");
  assert.equal(withCode.mode, "receive");
  assert.equal(withCode.room, "XYZ789");
  assert.equal(withCode.error, null);
  const withBadCode = parseSyncParams("?mode=receive&sync=nope");
  assert.equal(withBadCode.mode, "receive");
  assert.equal(withBadCode.room, null);
  assert.equal(withBadCode.error, "invalid-code");
  // Unknown mode falls back to sync/default routing.
  assert.equal(parseSyncParams("?mode=weird&sync=ABC234").mode, "receive");
  assert.equal(parseSyncParams("?mode=weird").mode, "send");
});

test("isPlayOnMobileEntry detects only send mode with from=play", () => {
  assert.equal(isPlayOnMobileEntry("?mode=send&from=play"), true);
  assert.equal(isPlayOnMobileEntry("?from=play"), true);
  assert.equal(isPlayOnMobileEntry("mode=send&from=play"), true);
  assert.equal(isPlayOnMobileEntry("?mode=receive&from=play"), false);
  assert.equal(isPlayOnMobileEntry("?sync=ABC234&from=play"), false);
  assert.equal(isPlayOnMobileEntry("?mode=send"), false);
  assert.equal(isPlayOnMobileEntry(""), false);
  assert.equal(isPlayOnMobileEntry(), false);
  assert.equal(isPlayOnMobileEntry("?mode=send&from=other"), false);
  assert.equal(isPlayOnMobileEntry(new URLSearchParams("mode=send&from=play")), true);
  assert.equal(isPlayOnMobileEntry(new URLSearchParams("from=play")), true);
  assert.equal(isPlayOnMobileEntry(new URLSearchParams("mode=receive&from=play")), false);
  assert.equal(isPlayOnMobileEntry(new URLSearchParams("sync=ABC234&from=play")), false);
});

test("lanPermissionSupported checks navigator.mediaDevices.getUserMedia", () => {
  assert.equal(lanPermissionSupported({ mediaDevices: { getUserMedia: () => {} } }), true);
  assert.equal(lanPermissionSupported({ mediaDevices: {} }), false);
  assert.equal(lanPermissionSupported({}), false);
  assert.equal(lanPermissionSupported(null), false);
});

test("normalizeRoomCode / isValidRoomCode", () => {
  assert.equal(normalizeRoomCode("  ab c234 "), "AB C234");
  assert.equal(normalizeRoomCode(null), "");
  assert.equal(isValidRoomCode("abc234"), true);
  assert.equal(isValidRoomCode("ABC234"), true);
  assert.equal(isValidRoomCode("ABC23"), false);
  assert.equal(isValidRoomCode("ABC23O"), false);
  assert.equal(isValidRoomCode(""), false);
  assert.equal(isValidRoomCode(undefined), false);
});

test("syncShareUrl builds ${origin}/play/?sync=<roomId>", () => {
  assert.equal(syncShareUrl("https://example.test", "abc234"), "https://example.test/play/?sync=ABC234");
  assert.equal(syncShareUrl("https://example.test/", "ABC234"), "https://example.test/play/?sync=ABC234");
  assert.equal(syncShareUrl("http://localhost:5299", "XYZ789"), "http://localhost:5299/play/?sync=XYZ789");
});

test("resolveSignalUrl prefers injected config, then apiBase, then same-origin", () => {
  assert.equal(
    resolveSignalUrl({ signalUrl: "wss://signal.example/ws-signal", apiBase: "https://api.example" }),
    "wss://signal.example/ws-signal",
  );
  assert.equal(
    resolveSignalUrl({ signalUrl: "  ", apiBase: "https://api.example/v1" }),
    "wss://api.example/ws-signal",
  );
  assert.equal(
    resolveSignalUrl({ apiBase: "http://127.0.0.1:8787" }),
    "ws://127.0.0.1:8787/ws-signal",
  );
  assert.equal(
    resolveSignalUrl({ location: { protocol: "https:", host: "play.example" } }),
    "wss://play.example/ws-signal",
  );
  assert.equal(
    resolveSignalUrl({ location: { protocol: "http:", host: "127.0.0.1:5299" } }),
    "ws://127.0.0.1:5299/ws-signal",
  );
  // Malformed apiBase falls back to same-origin.
  assert.equal(
    resolveSignalUrl({
      apiBase: "not a url",
      location: { protocol: "http:", host: "localhost:5299" },
    }),
    "ws://localhost:5299/ws-signal",
  );
  assert.equal(resolveApiBase({ __d2ApiBase: "https://api.example/" }), "https://api.example");
  assert.equal(resolveApiBase({}), "");
  assert.equal(resolveApiBase(null), "");
});

// ---------------------------------------------------------------------------
// Progress formatting
// ---------------------------------------------------------------------------

test("formatMB formats megabytes with one decimal place", () => {
  assert.equal(formatMB(0), "0.0 MB");
  assert.equal(formatMB(MB), "1.0 MB");
  assert.equal(formatMB(1.5 * MB), "1.5 MB");
  assert.equal(formatMB(123.45 * MB), "123.5 MB");
  assert.equal(formatMB(-10), "0.0 MB");
  assert.equal(formatMB(NaN), "0.0 MB");
  assert.equal(formatMB("12"), "0.0 MB");
});

test("progressPercent clamps and floors before completion", () => {
  assert.equal(progressPercent(0, 100), 0);
  assert.equal(progressPercent(50, 100), 50);
  assert.equal(progressPercent(99.9, 100), 99);
  assert.equal(progressPercent(100, 100), 100);
  assert.equal(progressPercent(150, 100), 100);
  assert.equal(progressPercent(10, 0), 0);
  assert.equal(progressPercent(-5, 100), 0);
  assert.equal(progressPercent(NaN, 100), 0);
});

test("formatProgress renders direction, MB and percent", () => {
  assert.equal(
    formatProgress({ direction: "send", bytes: 5 * MB, total: 20 * MB }),
    "Sending 5.0 MB / 20.0 MB (25%)",
  );
  assert.equal(
    formatProgress({ direction: "receive", bytes: 10 * MB, total: 20 * MB }),
    "Receiving 10.0 MB / 20.0 MB (50%)",
  );
  assert.equal(
    formatProgress({ direction: "receive", bytes: 0, total: 2.5 * MB }),
    "Receiving 0.0 MB / 2.5 MB (0%)",
  );
  // Missing/zero totals do not produce NaN.
  assert.equal(formatProgress({ direction: "send" }), "Sending 0.0 MB / 0.0 MB (0%)");
});

test("SYNC_FALLBACK_TIMEOUT_MS is 8 seconds", () => {
  assert.equal(SYNC_FALLBACK_TIMEOUT_MS, 8000);
});

// ---------------------------------------------------------------------------
// Quota decision helper
// ---------------------------------------------------------------------------

test("quotaDecision allows when available space covers the pack", () => {
  const ok = quotaDecision({ quota: 1000, usage: 200 }, 500);
  assert.deepEqual(ok, {
    ok: true,
    known: true,
    required: 500,
    available: 800,
    shortfall: 0,
    reason: null,
  });
  const exact = quotaDecision({ quota: 1000, usage: 200 }, 800);
  assert.equal(exact.ok, true);
  assert.equal(exact.available, 800);
});

test("quotaDecision refuses when the pack exceeds remaining space", () => {
  const bad = quotaDecision({ quota: 1000, usage: 200 }, 900);
  assert.equal(bad.ok, false);
  assert.equal(bad.known, true);
  assert.equal(bad.required, 900);
  assert.equal(bad.available, 800);
  assert.equal(bad.shortfall, 100);
  assert.equal(bad.reason, "quota");
  const over = quotaDecision({ quota: 100, usage: 500 }, 50);
  assert.equal(over.ok, false);
  assert.equal(over.available, 0);
  assert.equal(over.shortfall, 50);
});

test("quotaDecision allows when the estimate is unknown", () => {
  for (const estimate of [
    null,
    undefined,
    {},
    { quota: 0, usage: 0 },
    { quota: NaN, usage: 0 },
    { quota: 1000, usage: -1 },
  ]) {
    const result = quotaDecision(estimate, 500);
    assert.equal(result.ok, true, JSON.stringify(estimate));
    assert.equal(result.known, false, JSON.stringify(estimate));
    assert.equal(result.available, null);
  }
  assert.equal(quotaDecision({ quota: 1000, usage: 0 }, NaN).known, false);
  assert.equal(quotaDecision({ quota: 1000, usage: 0 }, -1).known, false);
});

test("checkQuota wraps navigator.storage.estimate() and tolerates failures", async () => {
  const refused = await checkQuota(500, {
    storage: { estimate: async () => ({ quota: 1000, usage: 800 }) },
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.available, 200);
  assert.equal(refused.shortfall, 300);

  const allowed = await checkQuota(500, {
    storage: { estimate: async () => ({ quota: 2000, usage: 100 }) },
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.available, 1900);

  const threw = await checkQuota(500, {
    storage: {
      estimate: async () => {
        throw new Error("estimate failed");
      },
    },
  });
  assert.equal(threw.ok, true);
  assert.equal(threw.known, false);

  const missing = await checkQuota(500, { storage: null });
  assert.equal(missing.ok, true);
  assert.equal(missing.known, false);
});

test("isQuotaError and quotaFailureMessage", () => {
  assert.equal(isQuotaError({ name: "QuotaExceededError" }), true);
  assert.equal(isQuotaError(new Error("QuotaExceededError: disk full")), true);
  assert.equal(isQuotaError("quota exceeded"), true);
  assert.equal(isQuotaError(new Error("network error")), false);
  assert.equal(isQuotaError(null), false);

  const decision = quotaDecision({ quota: 10 * MB, usage: 8 * MB }, 4 * MB);
  const message = quotaFailureMessage(decision);
  assert.match(message, /Not enough storage space/);
  assert.match(message, /4\.0 MB/);
  assert.match(message, /2\.0 MB/);
  assert.match(message, /QuotaExceededError/);
});

// ---------------------------------------------------------------------------
// QuotaGateWorker: quota check happens before the pack worker starts
// ---------------------------------------------------------------------------

function fakeWorker({ auto = [] } = {}) {
  const listeners = new Map();
  const posted = [];
  let terminated = false;
  const add = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  };
  const remove = (type, fn) => {
    listeners.get(type)?.delete(fn);
  };
  const dispatch = (type, event) => {
    for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
  };
  const worker = {
    posted,
    get terminated() {
      return terminated;
    },
    addEventListener(type, fn) {
      add(type, fn);
    },
    removeEventListener(type, fn) {
      remove(type, fn);
    },
    postMessage(message, transfer) {
      posted.push({ message, transfer });
      for (const item of auto) {
        if (item.when === message.type) {
          queueMicrotask(() => {
            dispatch("message", { data: item.data });
          });
        }
        if (item.errorWhen === message.type) {
          queueMicrotask(() => {
            dispatch("error", item.event ?? { message: "worker load failed" });
          });
        }
      }
    },
    terminate() {
      terminated = true;
    },
    emit(data) {
      dispatch("message", { data });
    },
    emitError(event) {
      dispatch("error", event);
    },
  };
  return worker;
}

test("QuotaGateWorker refuses insufficient quota before creating the pack worker", async () => {
  let created = 0;
  let decisionSeen = null;
  const gate = new QuotaGateWorker({
    root: null,
    createWorker: () => {
      created++;
      return fakeWorker();
    },
    quotaCheck: async () => quotaDecision({ quota: 1000, usage: 900 }, 500),
    onDecision: (d) => {
      decisionSeen = d;
    },
  });
  const events = [];
  gate.addEventListener("message", (event) => events.push(event.data));
  gate.postMessage({ type: "import-begin", totalBytes: 500 });
  gate.postMessage({ type: "import-chunk", data: new ArrayBuffer(4) }, [new ArrayBuffer(4)]);
  await tick();
  assert.equal(created, 0);
  assert.equal(decisionSeen.ok, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "error");
  assert.match(events[0].message, /Not enough storage space/);
  assert.match(events[0].message, /QuotaExceededError/);
  gate.terminate();
  assert.equal(created, 0);
});

test("QuotaGateWorker forwards queued import messages once quota passes", async () => {
  const real = fakeWorker();
  let resolveQuota;
  const gate = new QuotaGateWorker({
    root: null,
    createWorker: () => real,
    quotaCheck: () =>
      new Promise((resolve) => {
        resolveQuota = resolve;
      }),
  });
  const events = [];
  gate.addEventListener("message", (event) => events.push(event.data));
  const begin = { type: "import-begin", totalBytes: 100 };
  const chunk = { type: "import-chunk", data: new ArrayBuffer(8) };
  const end = { type: "import-end" };
  gate.postMessage(begin);
  gate.postMessage(chunk, [chunk.data]);
  gate.postMessage(end);
  assert.equal(real.posted.length, 0, "nothing reaches the real worker before the quota decision");

  resolveQuota(quotaDecision({ quota: 10_000, usage: 0 }, 100));
  await tick();
  assert.deepEqual(
    real.posted.map((p) => p.message),
    [begin, chunk, end],
  );
  assert.deepEqual(real.posted[1].transfer, [chunk.data]);

  // Worker messages now flow back through the gate listener.
  real.emit({ type: "pack-done", manifestHash: "abc123" });
  assert.deepEqual(events, [{ type: "pack-done", manifestHash: "abc123" }]);
  gate.terminate();
  assert.equal(real.terminated, true);
});

test("QuotaGateWorker treats a failing quota check as unknown (allows) and emits createWorker errors", async () => {
  let created = 0;
  const gate = new QuotaGateWorker({
    root: null,
    createWorker: () => {
      created++;
      throw new Error("worker blocked");
    },
    quotaCheck: async () => {
      throw new Error("estimate unavailable");
    },
  });
  const events = [];
  gate.addEventListener("message", (event) => events.push(event.data));
  gate.postMessage({ type: "import-begin", totalBytes: 10 });
  await tick();
  assert.equal(created, 1);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "error");
  assert.match(events[0].message, /worker blocked/);
});

test("QuotaGateWorker.terminate before decision suppresses worker creation and errors", async () => {
  let resolveQuota;
  let created = 0;
  const gate = new QuotaGateWorker({
    root: null,
    createWorker: () => {
      created++;
      return fakeWorker();
    },
    quotaCheck: () =>
      new Promise((resolve) => {
        resolveQuota = resolve;
      }),
  });
  const events = [];
  gate.addEventListener("message", (event) => events.push(event.data));
  gate.postMessage({ type: "import-begin", totalBytes: 10 });
  gate.terminate();
  resolveQuota(quotaDecision({ quota: 0, usage: 0 }, 10));
  await tick();
  assert.equal(created, 0);
  assert.deepEqual(events, []);
});

// ---------------------------------------------------------------------------
// Manual .zip import path (file.stream() -> worker protocol)
// ---------------------------------------------------------------------------

function fakeFile(chunks, size) {
  const total = size ?? chunks.reduce((sum, c) => sum + c.byteLength, 0);
  return {
    name: "d2s-asset-pack.zip",
    size: total,
    stream() {
      return new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });
    },
  };
}

test("importZipFile streams file.stream() through import-begin/chunk/end to pack-done", async () => {
  const real = fakeWorker({
    auto: [
      { when: "import-end", data: { type: "progress", bytes: 8, total: 8 } },
      { when: "import-end", data: { type: "pack-done", manifestHash: "hash-1" } },
    ],
  });
  const progress = [];
  const result = await importZipFile({
    file: fakeFile([new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6, 7, 8])]),
    createWorker: () => real,
    onProgress: (event) => progress.push(event),
  });
  assert.deepEqual(result, { manifestHash: "hash-1" });
  assert.deepEqual(progress, [{ direction: "receive", bytes: 8, total: 8 }]);
  assert.deepEqual(
    real.posted.map((p) => p.message.type),
    ["import-begin", "import-chunk", "import-chunk", "import-end"],
  );
  assert.equal(real.posted[0].message.totalBytes, 8);
  assert.deepEqual([...new Uint8Array(real.posted[1].message.data)], [1, 2, 3, 4]);
  assert.deepEqual([...new Uint8Array(real.posted[2].message.data)], [5, 6, 7, 8]);
  assert.equal(real.posted[1].transfer.length, 1);
  assert.equal(real.terminated, true);
});

test("importZipFile rejects on worker error and on bad file", async () => {
  const real = fakeWorker({
    auto: [{ when: "import-end", data: { type: "error", message: "QuotaExceededError: full" } }],
  });
  await assert.rejects(
    importZipFile({ file: fakeFile([new Uint8Array([1])]), createWorker: () => real }),
    /QuotaExceededError: full/,
  );
  assert.equal(isQuotaError(new Error("QuotaExceededError: full")), true);
  await assert.rejects(importZipFile({ file: null }), /stream/);
});

test("importZipFile rejects, cancels the file stream and terminates on worker error events", async () => {
  let cancelled = false;
  const file = {
    name: "d2s-asset-pack.zip",
    size: 4096,
    get cancelled() {
      return cancelled;
    },
    stream() {
      return new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3, 4]));
        },
        cancel() {
          cancelled = true;
        },
      });
    },
  };
  const real = fakeWorker();
  const promise = importZipFile({ file, createWorker: () => real });
  await tick();
  assert.deepEqual(
    real.posted.map((p) => p.message.type),
    ["import-begin", "import-chunk"],
  );
  // Simulate a module-worker load failure (404 / unsupported / eval throw).
  real.emitError({ message: "Failed to load module script: 404" });
  await assert.rejects(promise, /Failed to load module script: 404/);
  assert.equal(real.terminated, true);
  assert.equal(cancelled, true);
  // No trailing import-end or chunks are posted after settlement.
  assert.deepEqual(
    real.posted.map((p) => p.message.type),
    ["import-begin", "import-chunk"],
  );
});

test("importZipFile abort signal cancels the worker and rejects with AbortError", async () => {
  let cancelled = false;
  const file = {
    name: "d2s-asset-pack.zip",
    size: 100,
    stream() {
      return new ReadableStream({
        start() {},
        cancel() {
          cancelled = true;
        },
      });
    },
  };
  const worker = fakeWorker({
    auto: [
      {
        when: "cancel",
        data: { type: "error", message: "asset-pack worker: import cancelled" },
      },
    ],
  });
  const controller = new AbortController();
  const promise = importZipFile({
    file,
    createWorker: () => worker,
    signal: controller.signal,
  });
  await tick();
  assert.deepEqual(
    worker.posted.map((p) => p.message.type),
    ["import-begin"],
  );
  controller.abort();
  await assert.rejects(promise, (err) => err.name === "AbortError" || /cancel/i.test(err.message));
  assert.equal(cancelled, true);
  assert.equal(worker.terminated, true);
  assert.ok(worker.posted.some((p) => p.message.type === "cancel"));
});

test("importZipFile handles error events without a message and onerror-only workers", async () => {
  const real = fakeWorker();
  const promise = importZipFile({
    file: fakeFile([new Uint8Array([1, 2])]),
    createWorker: () => real,
  });
  await tick();
  real.emitError({});
  await assert.rejects(promise, /failed to load or crashed/);

  // Worker-like objects without addEventListener wire onmessage/onerror.
  let onerror = null;
  let onmessage = null;
  let terminated = false;
  const posted = [];
  const legacy = {
    postMessage(message) {
      posted.push(message.type);
    },
    terminate() {
      terminated = true;
    },
    set onmessage(fn) {
      onmessage = fn;
    },
    get onmessage() {
      return onmessage;
    },
    set onerror(fn) {
      onerror = fn;
    },
    get onerror() {
      return onerror;
    },
  };
  const legacyPromise = importZipFile({
    file: fakeFile([new Uint8Array([9])]),
    createWorker: () => legacy,
  });
  await tick();
  assert.deepEqual(posted, ["import-begin", "import-chunk", "import-end"]);
  assert.equal(typeof onerror, "function");
  onerror({ message: "legacy worker crash" });
  await assert.rejects(legacyPromise, /legacy worker crash/);
  assert.equal(terminated, true);
});

function makeExportWorker({ chunks = [], totalBytes = 0, error = null } = {}) {
  const listeners = new Map();
  const posted = [];
  let terminated = false;
  const dispatch = (type, event) => {
    for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
  };
  const worker = {
    posted,
    get terminated() {
      return terminated;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    postMessage(message) {
      posted.push(message);
      if (message.type !== "export-start") return;
      queueMicrotask(() => {
        if (terminated) return;
        if (error) {
          dispatch("message", { data: { type: "error", message: error } });
          return;
        }
        for (const chunk of chunks) {
          dispatch("message", { data: { type: "chunk", data: chunk } });
        }
        dispatch("message", { data: { type: "export-done", manifestHash: "hash-export", totalBytes } });
      });
    },
    terminate() {
      terminated = true;
    },
  };
  return worker;
}

test("downloadPackFile streams chunks to showSaveFilePicker writable without a parts array", async () => {
  const writes = [];
  const progress = [];
  let closed = false;
  let aborted = false;
  const pickerCalls = [];
  const worker = makeExportWorker({
    chunks: [new Uint8Array([1, 2, 3]).buffer, new Uint8Array([4, 5]).buffer],
    totalBytes: 99,
  });
  const result = await downloadPackFile({
    createWorker: () => worker,
    showSaveFilePicker: async (opts) => {
      pickerCalls.push(opts);
      return {
        async createWritable() {
          return {
            async write(data) {
              writes.push([...new Uint8Array(data)]);
            },
            async close() {
              closed = true;
            },
            async abort() {
              aborted = true;
            },
          };
        },
      };
    },
    onProgress: (event) => progress.push(event),
    saveBlob: () => {
      throw new Error("blob path must not be used when the picker exists");
    },
  });
  assert.deepEqual(result, { saved: true, method: "file", bytes: 5, totalBytes: 99 });
  assert.equal(pickerCalls.length, 1);
  assert.equal(pickerCalls[0].suggestedName, PACK_FILE_NAME);
  assert.deepEqual(writes, [
    [1, 2, 3],
    [4, 5],
  ]);
  assert.equal(closed, true);
  assert.equal(aborted, false);
  assert.equal(worker.terminated, true);
  assert.ok(progress.some((event) => event.bytes === 3));
  assert.equal(progress.at(-1).bytes, 5);
  assert.equal(progress.at(-1).total, 99);
});

test("downloadPackFile falls back to a Blob save only when showSaveFilePicker is unavailable", async () => {
  let saved = null;
  const chunks = [new Uint8Array([1, 2, 3]).buffer, new Uint8Array([4, 5]).buffer];
  const worker = makeExportWorker({ chunks, totalBytes: 77 });
  const result = await downloadPackFile({
    createWorker: () => worker,
    showSaveFilePicker: null,
    saveBlob: async (info) => {
      saved = info;
    },
  });
  assert.deepEqual(result, { saved: true, method: "blob", bytes: 5, totalBytes: 77 });
  assert.equal(saved.parts.length, 2);
  assert.equal(saved.parts[0].byteLength, 3);
  assert.equal(saved.bytes, 5);
  assert.equal(saved.totalBytes, 77);
  assert.equal(saved.fileName, PACK_FILE_NAME);
  assert.equal(worker.terminated, true);
});

test("downloadPackFile treats picker AbortError as cancelled without starting a worker", async () => {
  let created = 0;
  const result = await downloadPackFile({
    createWorker: () => {
      created++;
      return makeExportWorker({ chunks: [] });
    },
    showSaveFilePicker: async () => {
      const err = new Error("user cancelled");
      err.name = "AbortError";
      throw err;
    },
    saveBlob: () => {
      throw new Error("no blob");
    },
  });
  assert.deepEqual(result, { saved: false, cancelled: true, method: "file", bytes: 0 });
  assert.equal(created, 0);
});

test("downloadPackFile aborts the writable and terminates the worker on export errors", async () => {
  let aborted = false;
  const worker = makeExportWorker({ chunks: [], error: "export failed" });
  await assert.rejects(
    downloadPackFile({
      createWorker: () => worker,
      showSaveFilePicker: async () => ({
        async createWritable() {
          return {
            async write() {},
            async close() {},
            async abort() {
              aborted = true;
            },
          };
        },
      }),
      saveBlob: () => {},
    }),
    /export failed/,
  );
  assert.equal(aborted, true);
  assert.equal(worker.terminated, true);
});

// ---------------------------------------------------------------------------
// Standalone / add-to-home-screen helpers
// ---------------------------------------------------------------------------

test("isStandalone checks display-mode matchMedia and navigator.standalone", () => {
  assert.equal(
    isStandalone({ matchMedia: () => ({ matches: true }), navigator: {} }),
    true,
  );
  assert.equal(
    isStandalone({ matchMedia: () => ({ matches: false }), navigator: {} }),
    false,
  );
  assert.equal(
    isStandalone({
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
    }),
    true,
  );
  assert.equal(isStandalone({ navigator: {} }), false);
  assert.equal(isStandalone({}), false);
});

test("addHomeSteps returns platform-specific instructions", () => {
  const ios = addHomeSteps({
    navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone" },
  });
  assert.match(ios.join(" "), /Share/);
  const android = addHomeSteps({
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130", platform: "Linux armv8l" },
  });
  assert.match(android.join(" "), /Add to Home screen|Install app/i);
  const desktop = addHomeSteps({
    navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 },
  });
  assert.equal(desktop.length, 3);
});

// ---------------------------------------------------------------------------
// Smoke list: static wiring checks (no browser required)
// ---------------------------------------------------------------------------

test("smoke list: sync.html has the required controls, offline scripts and no remote assets", () => {
  const html = readShim("sync.html");
  const requiredIds = [
    "page-title",
    "page-sub",
    "mode-tabs",
    "back-to-game",
    "tab-send",
    "tab-receive",
    "panel-send",
    "panel-receive",
    "send-start-card",
    "send-card",
    "start-send",
    "start-send-anyway",
    "send-start-status",
    "send-state-text",
    "send-bar",
    "send-room",
    "qr",
    "room-code",
    "share-url",
    "download-zip",
    "download-status",
    "receive-state-text",
    "receive-bar",
    "receive-message",
    "receive-fallback-note",
    "add-home",
    "add-home-steps",
    "continue-game",
    "manual-code-form",
    "manual-code",
    "zip-input",
    "zip-status",
  ];
  for (const id of requiredIds) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /<input id="zip-input" type="file" accept="\.zip/);
  const backTag = html.match(/<a\b[^>]*\bid="back-to-game"[^>]*>/)?.[0] ?? "";
  assert.ok(backTag, "missing #back-to-game anchor");
  assert.match(backTag, /href="\/play\/"/);
  assert.match(backTag, /\bhidden\b/);
  assert.match(html, />← Back to the game<\/a>/);
  assert.match(html, /<script src="\/shim\/vendor\/qrcode\.js"><\/script>/);
  assert.match(html, /<script type="module" src="\/shim\/sync\.js\?v=\d+"><\/script>/);
  assert.match(html, /id="start-send"[^>]*>Start transfer<\/button>/);
  assert.match(html, /<strong>Why microphone access\?<\/strong>/);
  assert.match(html, /Desktop Chrome hides this device's Wi-Fi address from other devices as a privacy measure/i);
  assert.match(html, /Android phones such as Chrome on Android can't resolve that hidden address/i);
  assert.match(html, /Allowing microphone access lets Chrome share this device's real Wi-Fi address with your phone/i);
  assert.match(html, /no audio is recorded, kept, or sent anywhere/i);
  // Offline: no remote scripts/styles/images/fonts.
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//i);
  assert.doesNotMatch(html, /url\(\s*["']?https?:\/\//i);
  // LAN-only copy: both devices must be on the same Wi-Fi network; off-LAN uses .zip.
  const sameWifiHtml = html.match(/both devices must be connected to the same Wi-Fi network/gi) ?? [];
  assert.ok(
    sameWifiHtml.length >= 4,
    "sync.html must state the same Wi-Fi network requirement in the main views",
  );
  assert.match(
    html,
    /id="page-sub"[^>]*>[^<]*both devices must be connected to the same Wi-Fi network/i,
  );
  assert.match(
    html,
    /both devices must be connected to the same Wi-Fi network\.\s*Scan the QR code/i,
  );
  assert.match(
    html,
    /<h2>Pair with the sending device<\/h2>\s*<p[^>]*>[^<]*both devices must be connected to the same Wi-Fi network/i,
  );
  assert.match(html, /different networks/i);
  assert.match(html, /guest Wi-Fi/i);
  assert.match(html, /VPN/i);
  assert.match(html, /\.zip/i);
});

test("smoke list: sync.js wires send, receive, quota, fallback import and /play/ redirect", () => {
  const js = readShim("sync.js");
  for (const needle of [
    "connectSignaling",
    "sendAssets",
    "receiveAssets",
    "createStagingStore",
    "clearSyncStaging",
    "QuotaGateWorker",
    "importZipFile",
    "navigator.storage",
    "matchMedia(\"(display-mode: standalone)\")",
    "location.assign(\"/play/\")",
    "file.stream()",
    "asset-pack.worker.js",
    "d2s-asset-pack.zip",
    "/play/?sync=",
    "import-begin",
    "import-end",
    'addEventListener("error"',
    "isPlayOnMobileEntry",
    "lanPermissionSupported",
    "getUserMedia",
    "audio: true",
    "Requesting the local Wi-Fi address",
    "Play on Mobile",
    "from=play",
    "./asset-sync.js?v=",
  ]) {
    assert.ok(js.includes(needle), `sync.js missing ${needle}`);
  }
  assert.match(js, /modeTabs\.hidden\s*=\s*true/);
  assert.match(js, /backToGame\.hidden\s*=\s*false/);
  assert.match(js, /type:\s*"module"/);
  assert.match(js, /totalBytes/);
  assert.match(js, /download/i);
  assert.match(js, /AbortController/);
  assert.match(js, /signal:\s*controller\?\.signal/);
  assert.match(js, /signal:\s*state\.receive\.controller\?\.signal/);
  assert.match(js, /downloadPackFile/);
  assert.match(js, /addEventListener\("pagehide"/);
  assert.match(js, /state\.receive\.controller\?\.abort\(\)/);
  assert.match(js, /state\.receive\.importController\?\.abort\(\)/);
  // LAN-only copy: focused entry and waiting/fallback/error hints require same Wi-Fi.
  const sameWifiJs = js.match(/both devices must be connected to the same Wi-Fi network/gi) ?? [];
  assert.ok(
    sameWifiJs.length >= 5,
    `sync.js must state the same Wi-Fi network requirement in hints (found ${sameWifiJs.length})`,
  );
  assert.match(
    js,
    /Both devices must be connected to the same Wi-Fi network\. Scan the QR code with your phone/,
  );
  assert.match(js, /different networks, guest Wi-Fi\/client isolation, or VPNs/i);
  assert.match(
    js,
    /Still waiting after 8 seconds\? Both devices must be connected to the same Wi-Fi network/,
  );
  assert.match(js, /\.zip Pack/);
});

test("smoke list: vendored qrcode.js is MIT-licensed and generates a QR offline", () => {
  const source = readShim("vendor/qrcode.js");
  assert.match(source, /MIT license/i);
  assert.match(source, /Kazuhiko Arase/);
  assert.match(source, /qrcode/);
  // Run as a classic browser script (no exports/define) in a clean VM context.
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "qrcode.js" });
  assert.equal(typeof sandbox.qrcode, "function");
  const qr = sandbox.qrcode(0, "M");
  qr.addData("https://example.test/?sync=ABC234");
  qr.make();
  const count = qr.getModuleCount();
  assert.ok(count >= 21, `expected real QR modules, got ${count}`);
  assert.equal(typeof qr.isDark(0, 0), "boolean");
  assert.ok(qr.createSvgTag({ cellSize: 4, margin: 0 }).includes("<svg"));
});

test("smoke list: boot.js routes ?sync= to the sync page before the setup gate", () => {
  const boot = readShim("boot.js");
  assert.match(boot, /new URLSearchParams\(location\.search\)\.get\("sync"\)/);
  assert.match(boot, /location\.replace\(`\/shim\/sync\.html\?sync=\$\{encodeURIComponent\(sync\)\}/);
  assert.match(boot, /mode === "send" \|\| mode === "receive"/);
  const routeIdx = boot.indexOf("location.replace(`/shim/sync.html");
  const gateIdx = boot.indexOf("await initShim()");
  assert.ok(routeIdx !== -1 && gateIdx !== -1 && routeIdx < gateIdx, "sync redirect precedes initShim");
});

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

test("serve.mjs injects runtime config into /shim/sync.html before its scripts", async () => {
  const serve = fs.readFileSync(path.join(here, "../serve.mjs"), "utf8");
  assert.match(
    serve,
    /pathname === "\/shim\/sync\.html"[\s\S]*?injectRuntimeConfig\(body\.toString\("utf8"\), req\)/,
  );
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [path.join(here, "../serve.mjs"), "--port", String(port)],
    {
      cwd: path.resolve(here, "../../.."),
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  try {
    const url = `http://127.0.0.1:${port}/shim/sync.html`;
    let html = null;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && child.exitCode === null) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          html = await res.text();
          break;
        }
      } catch {
        // Not listening yet.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(html, `sync page was not served (stderr: ${stderr.slice(0, 400)})`);
    assert.match(html, /<script>window\.__d2ApiBase = ""; window\.__d2SignalUrl = "ws:\/\/127\.0\.0\.1:\d+\/ws-signal";(?: window\.__d2LockId = "[^"]+";)?<\/script>/);
    assert.match(html, new RegExp(`window\\.__d2SignalUrl = "ws://127\\.0\\.0\\.1:${port}/ws-signal"`));
    const configIdx = html.indexOf("window.__d2ApiBase");
    const headEndIdx = html.indexOf("</head>");
    const syncScriptMatch = html.match(/<script type="module" src="\/shim\/sync\.js(\?v=\d+)?"><\/script>/);
    const syncScriptIdx = syncScriptMatch ? syncScriptMatch.index : -1;
    const qrScriptIdx = html.indexOf('<script src="/shim/vendor/qrcode.js"></script>');
    assert.ok(configIdx !== -1 && headEndIdx !== -1 && syncScriptIdx !== -1 && qrScriptIdx !== -1);
    assert.ok(configIdx < headEndIdx, "config is injected into <head>");
    assert.ok(configIdx < syncScriptIdx, "config precedes the sync module script");
    assert.ok(configIdx < qrScriptIdx, "config precedes the QR vendor script");
  } finally {
    try {
      child.kill("SIGTERM");
    } catch {
      // Already gone.
    }
    await new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, 1000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
});

test("smoke list: serve.mjs setup transform links to the sync page", () => {
  const serve = fs.readFileSync(path.join(here, "../serve.mjs"), "utf8");
  assert.match(serve, /href="\/shim\/sync\.html"/);
  assert.match(serve, /function injectSyncLink\(html\)/);
  assert.match(serve, /function transformSetupHtml\(html, req\)[\s\S]*injectSyncLink\(out\)/);
  // Run the actual injected-link snippet from serve.mjs against setup-like HTML.
  const constMatch = serve.match(/const SETUP_SYNC_LINK =\n[\s\S]*?;\n/);
  const fnStart = serve.indexOf("function injectSyncLink(html)");
  const fnEnd = serve.indexOf("\n}\n", fnStart);
  assert.ok(constMatch && fnStart !== -1 && fnEnd !== -1, "injectSyncLink source found");
  const snippet = `${constMatch[0]}\n${serve.slice(fnStart, fnEnd + 2)}`;
  const injectSyncLink = vm.runInNewContext(`${snippet}\ninjectSyncLink`);
  assert.equal(typeof injectSyncLink, "function");

  const setupHtml =
    '<!doctype html><html><body><div class="stage"><main><p class="legal">legal</p></main></div></body></html>';
  const out = injectSyncLink(setupHtml);
  assert.match(out, /<a href="\/shim\/sync\.html"[^>]*>Send\/receive files from another device<\/a>/);
  assert.ok(out.indexOf('href="/shim/sync.html"') < out.indexOf('<p class="legal"'));
  assert.equal(injectSyncLink(out), out, "injection is idempotent");
  // Fallbacks when the setup page has no legal/main marker.
  const noMain = injectSyncLink("<html><body>hi</body></html>");
  assert.match(noMain, /<\/body>/);
  assert.match(noMain, /href="\/shim\/sync\.html"/);

  // Optional check against the local extracted setup page when present.
  const setupPath = path.resolve(here, "../../../extracted/desktop/dist/setup/index.html");
  if (fs.existsSync(setupPath)) {
    const realOut = injectSyncLink(fs.readFileSync(setupPath, "utf8"));
    assert.ok(realOut.indexOf('href="/shim/sync.html"') < realOut.indexOf('<p class="legal"'));
  }
});
