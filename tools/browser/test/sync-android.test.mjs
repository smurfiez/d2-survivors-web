import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exportPack } from "../shim/asset-pack.mjs";
import { readActive } from "../shim/opfs.js";
import {
  acquireScreenWakeLock,
  createNativeSyncRoot,
  createSyncPackWorkerFactory,
  defaultPackWorker,
  importZipSource,
  isStandalone,
  requestPersistentStorage,
} from "../shim/sync.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const syncSource = fs.readFileSync(path.resolve(here, "../shim/sync.js"), "utf8");
const enc = new TextEncoder();

async function waitFor(predicate, tries = 400) {
  for (let i = 0; i < tries; i++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.ok(await predicate(), "condition was not met in time");
}

function withGlobals(values, fn) {
  const keys = Object.keys(values);
  const previous = new Map(keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: values[key],
    });
  }
  const restore = () => {
    for (const key of keys) {
      const desc = previous.get(key);
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  };
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result.finally(restore);
    }
    restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

// Minimal STORED zip writer matching NativeAssetStore.writePackZip layout
// (local headers with known sizes; the parser stops before the central dir).
function makeStoredZip(entries) {
  const parts = [];
  for (const [name, data] of entries) {
    const nameBytes = enc.encode(name);
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    const header = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint32(14, 0, true);
    view.setUint32(18, bytes.length, true);
    view.setUint32(22, bytes.length, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    header.set(nameBytes, 30);
    parts.push(header, bytes);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeNativePackZip() {
  const items = enc.encode('{"item":"cap"}');
  const table = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const manifest = {
    format: "d2s-asset-pack/1",
    build: "build-native",
    totalBytes: items.length + table.length,
    files: [
      { path: "items.json", size: items.length },
      { path: "sub/table.bin", size: table.length },
    ],
  };
  return makeStoredZip([
    ["manifest.json", JSON.stringify(manifest)],
    ["items.json", items],
    ["sub/table.bin", table],
  ]);
}

function makeFakeAssets(zipBytes = new Uint8Array(0), { exportStep = 0 } = {}) {
  const calls = [];
  return {
    calls,
    async importZip(onProgress) {
      calls.push(["importZip"]);
      if (typeof onProgress === "function") {
        onProgress({ bytes: 4, total: 8 });
        onProgress({ bytes: 8, total: 8 });
      }
      return { manifestHash: "native-zip-hash" };
    },
    async beginSync(meta) {
      calls.push(["beginSync", meta]);
      return { sessionId: "s1" };
    },
    async writeSyncChunk(sessionId, bytes) {
      calls.push(["writeSyncChunk", sessionId, [...new Uint8Array(bytes)]]);
    },
    async finalizeSync(sessionId, onProgress) {
      calls.push(["finalizeSync", sessionId]);
      if (typeof onProgress === "function") onProgress({ bytes: 5, total: 5 });
      return { manifestHash: "native-sync-hash" };
    },
    async cancelSync(sessionId) {
      calls.push(["cancelSync", sessionId]);
    },
    async beginExport() {
      calls.push(["beginExport"]);
      return {
        sessionId: "e1",
        totalBytes: zipBytes.length,
        manifest: { build: "build-native", manifestHash: "native-export-hash" },
      };
    },
    async readExportChunk(sessionId, offset, length) {
      calls.push(["readExportChunk", sessionId, offset, length]);
      const take =
        exportStep > 0 ? Math.min(length, exportStep) : length;
      return zipBytes.slice(offset, offset + take).buffer;
    },
    async endExport(sessionId) {
      calls.push(["endExport", sessionId]);
    },
  };
}

function makeFakeFile(chunks) {
  return {
    name: "d2s-asset-pack.zip",
    size: chunks.reduce((sum, chunk) => sum + chunk.length, 0),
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

function makeFakeWorker() {
  const listeners = new Map();
  const posted = [];
  let terminated = false;
  const emit = (data) => {
    for (const fn of [...(listeners.get("message") ?? [])]) fn({ data });
  };
  return {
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
      if (message.type === "import-end") {
        queueMicrotask(() => {
          if (!terminated) emit({ type: "pack-done", manifestHash: "worker-hash" });
        });
      }
    },
    terminate() {
      terminated = true;
    },
  };
}

// ---------------------------------------------------------------------------
// isStandalone: fullscreen counts as installed
// ---------------------------------------------------------------------------

test("isStandalone returns true for display-mode fullscreen and standalone", () => {
  const media = (target) => (query) => ({ matches: query === target, media: query });
  assert.equal(
    isStandalone({ matchMedia: media("(display-mode: fullscreen)"), navigator: {} }),
    true,
  );
  assert.equal(
    isStandalone({ matchMedia: media("(display-mode: standalone)"), navigator: {} }),
    true,
  );
  assert.equal(
    isStandalone({ matchMedia: media("(display-mode: browser)"), navigator: {} }),
    false,
  );
  // Fallback when matchMedia throws.
  assert.equal(
    isStandalone({
      matchMedia: () => {
        throw new Error("unsupported query");
      },
      navigator: { standalone: true },
    }),
    true,
  );
  assert.equal(isStandalone({}), false);
});

// ---------------------------------------------------------------------------
// storage.persist() and Wake Lock helpers (best-effort with fallbacks)
// ---------------------------------------------------------------------------

test("requestPersistentStorage calls persist once and tolerates failures", async () => {
  const calls = [];
  const storage = {
    async persist() {
      calls.push("persist");
      return true;
    },
  };
  assert.equal(await requestPersistentStorage(storage), true);
  assert.deepEqual(calls, ["persist"]);

  assert.equal(
    await requestPersistentStorage({
      async persist() {
        throw new Error("denied");
      },
    }),
    false,
  );
  assert.equal(await requestPersistentStorage({}), false);
  assert.equal(await requestPersistentStorage(null), false);
});

test("acquireScreenWakeLock requests screen lock, releases once, and handles fallbacks", async () => {
  const requests = [];
  const released = [];
  const lock = {
    async release() {
      released.push("release");
    },
  };
  const nav = {
    wakeLock: {
      request(kind) {
        requests.push(kind);
        return Promise.resolve(lock);
      },
    },
  };
  const release = acquireScreenWakeLock(nav);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(requests, ["screen"]);
  release();
  release();
  assert.equal(released.length, 1);

  // Unsupported wakeLock, rejected request, and synchronous throws are safe.
  const noop = acquireScreenWakeLock({});
  noop();
  const rejecting = acquireScreenWakeLock({
    wakeLock: { request: () => Promise.reject(new Error("NotAllowedError")) },
  });
  const throwing = acquireScreenWakeLock({
    wakeLock: {
      request: () => {
        throw new Error("NotAllowedError");
      },
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  rejecting();
  throwing();

  // Release before the request resolves still releases the late sentinel.
  let lateReleased = 0;
  let resolveLock;
  const pendingRelease = acquireScreenWakeLock({
    wakeLock: {
      request: () => new Promise((resolve) => {
        resolveLock = resolve;
      }),
    },
  });
  pendingRelease();
  resolveLock({
    async release() {
      lateReleased++;
    },
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(lateReleased, 1);
});

// ---------------------------------------------------------------------------
// Native .zip import routing
// ---------------------------------------------------------------------------

test("importZipSource prefers __d2sAndroidAssets.importZip and normalizes progress", async () => {
  const assets = makeFakeAssets();
  const progress = [];
  let streamCalled = false;
  const file = {
    name: "pack.zip",
    size: 8,
    stream() {
      streamCalled = true;
      throw new Error("browser stream should not be used on Android");
    },
  };
  const result = await importZipSource({
    file,
    assets,
    onProgress: (event) => progress.push(event),
  });
  assert.deepEqual(result, { manifestHash: "native-zip-hash" });
  assert.equal(streamCalled, false);
  assert.deepEqual(
    assets.calls.map(([name]) => name),
    ["importZip"],
  );
  assert.deepEqual(progress, [
    { direction: "receive", bytes: 4, total: 8 },
    { direction: "receive", bytes: 8, total: 8 },
  ]);
});

test("importZipSource falls back cleanly to importZipFile when native importZip is absent", async () => {
  const worker = makeFakeWorker();
  const progress = [];
  const result = await importZipSource({
    file: makeFakeFile([new Uint8Array([1, 2]), new Uint8Array([3, 4])]),
    createWorker: () => worker,
    assets: null,
    onProgress: (event) => progress.push(event),
  });
  assert.deepEqual(result, { manifestHash: "worker-hash" });
  assert.deepEqual(
    worker.posted.map((message) => message.type),
    ["import-begin", "import-chunk", "import-chunk", "import-end"],
  );
  assert.equal(worker.terminated, true);
  assert.ok(Array.isArray(progress));

  // Native object without importZip also falls back.
  const fallbackWorker = makeFakeWorker();
  const fallback = await importZipSource({
    file: makeFakeFile([new Uint8Array([9])]),
    createWorker: () => fallbackWorker,
    assets: { importZip: null },
  });
  assert.deepEqual(fallback, { manifestHash: "worker-hash" });
});

// ---------------------------------------------------------------------------
// createAndroidPackWorker wiring for WebRTC send/receive
// ---------------------------------------------------------------------------

test("defaultPackWorker swaps to createAndroidPackWorker when __d2sAndroidAssets is present", async () => {
  const assets = makeFakeAssets();
  const syncActive = [];
  await withGlobals(
    {
      __d2sAndroidAssets: assets,
      __d2sAndroid: { setSyncActive: (active) => syncActive.push(active) },
    },
    async () => {
      const worker = defaultPackWorker();
      const messages = [];
      worker.addEventListener("message", (event) => messages.push(event.data));
      worker.postMessage({ type: "import-begin", totalBytes: 3 });
      worker.postMessage({ type: "import-chunk", data: new Uint8Array([1, 2, 3]).buffer });
      worker.postMessage({ type: "import-end" });
      await waitFor(() => messages.some((message) => message.type === "pack-done"));
      assert.deepEqual(
        assets.calls.map(([name]) => name),
        ["beginSync", "writeSyncChunk", "finalizeSync"],
      );
      assert.deepEqual(syncActive, [true, false]);
      assert.deepEqual(messages.find((message) => message.type === "pack-done"), {
        type: "pack-done",
        manifestHash: "native-sync-hash",
      });
      worker.terminate();
    },
  );
});

test("WebRTC receive worker factory streams imports to NativeAssetStore via createAndroidPackWorker", async () => {
  const assets = makeFakeAssets();
  const syncActive = [];
  await withGlobals(
    {
      __d2sAndroidAssets: assets,
      __d2sAndroid: { setSyncActive: (active) => syncActive.push(active) },
    },
    async () => {
      const factory = createSyncPackWorkerFactory({
        quotaCheck: async () => ({ ok: true, known: false, required: 0, available: null, shortfall: 0, reason: null }),
      });
      const worker = factory({ root: { getDirectoryHandle() {} } });
      const messages = [];
      worker.addEventListener("message", (event) => messages.push(event.data));
      worker.postMessage({ type: "import-begin", totalBytes: 5 });
      await waitFor(() => assets.calls.some(([name]) => name === "beginSync"));
      worker.postMessage({ type: "import-chunk", data: new Uint8Array([1, 2]).buffer });
      worker.postMessage({ type: "import-chunk", data: new Uint8Array([3, 4, 5]) });
      worker.postMessage({ type: "import-end" });
      await waitFor(() => messages.some((message) => message.type === "pack-done"));
      assert.deepEqual(
        assets.calls.map(([name]) => name),
        ["beginSync", "writeSyncChunk", "writeSyncChunk", "finalizeSync"],
      );
      assert.equal(assets.calls[0][1].totalBytes, 5);
      assert.deepEqual(assets.calls[1], ["writeSyncChunk", "s1", [1, 2]]);
      assert.deepEqual(assets.calls[2], ["writeSyncChunk", "s1", [3, 4, 5]]);
      assert.deepEqual(syncActive, [true, false]);
      assert.deepEqual(messages.find((message) => message.type === "pack-done"), {
        type: "pack-done",
        manifestHash: "native-sync-hash",
      });
      worker.terminate();
    },
  );
});

test("WebRTC send builds its pack root through createAndroidPackWorker export", async () => {
  const zipBytes = makeNativePackZip();
  const assets = makeFakeAssets(zipBytes, { exportStep: 13 });
  const syncActive = [];
  await withGlobals(
    {
      __d2sAndroidAssets: assets,
      __d2sAndroid: { setSyncActive: (active) => syncActive.push(active) },
    },
    async () => {
      const root = await createNativeSyncRoot();
      const active = await readActive(root);
      assert.equal(active.build, "build-native");
      assert.equal(active.manifestHash, "native-export-hash");
      const callNames = assets.calls.map(([name]) => name);
      assert.equal(callNames[0], "beginExport");
      assert.ok(callNames.includes("readExportChunk"));
      assert.equal(callNames.at(-1), "endExport");
      assert.ok(callNames.filter((name) => name === "readExportChunk").length > 1);
      assert.deepEqual(syncActive, [true, false]);

      const chunks = [];
      const result = await exportPack(root, (chunk) => {
        chunks.push(chunk.slice());
      });
      assert.equal(typeof result.manifestHash, "string");
      assert.ok(result.manifestHash.length > 0);
      assert.equal(result.totalBytes, enc.encode('{"item":"cap"}').length + 8);
      assert.ok(chunks.length > 0);
      const combined = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.length;
      }
      const text = new TextDecoder("latin1").decode(combined);
      assert.match(text, /manifest\.json/);
      assert.match(text, /items\.json/);
      assert.match(text, /sub\/table\.bin/);
      // Stored binary entry payload survives intact.
      const payload = [1, 2, 3, 4, 5, 6, 7, 8];
      let found = false;
      for (let i = 0; i <= combined.length - payload.length && !found; i++) {
        found = payload.every((byte, offset) => combined[i + offset] === byte);
      }
      assert.ok(found, "binary payload missing from exported pack");
    },
  );
});

// ---------------------------------------------------------------------------
// Static wiring checks (page-level glue that needs a DOM)
// ---------------------------------------------------------------------------

test("sync.js keeps transient visibility changes from clearing staging and guards pagehide on Android", () => {
  assert.match(syncSource, /display-mode: fullscreen/);
  assert.match(syncSource, /addEventListener\("visibilitychange"/);
  assert.match(syncSource, /__d2sAndroidAssets/);
  assert.match(syncSource, /createAndroidPackWorker/);
  assert.match(syncSource, /createSyncPackWorkerFactory/);
  assert.match(syncSource, /syncRootForSend/);
  assert.match(syncSource, /syncRootForReceive/);
  assert.match(syncSource, /requestPersistentStorage/);
  assert.match(syncSource, /acquireScreenWakeLock/);
  assert.match(syncSource, /const androidShell = Boolean\(globalThis\.__d2sAndroid\)/);
  assert.match(syncSource, /cancelReceive\(\{ clearStaging: !androidShell \}\)/);
  // The visibilitychange handler must not call clearSyncStaging/cancelReceive.
  const visStart = syncSource.indexOf('addEventListener("visibilitychange"');
  const visEnd = syncSource.indexOf("});", visStart);
  const visBody = syncSource.slice(visStart, visEnd);
  assert.doesNotMatch(visBody, /clearSyncStaging|cancelReceive|clearStaging/);
});
