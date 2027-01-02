import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SOURCE = readFileSync(
  new URL("../app/src/main/assets/preload.js", import.meta.url),
  "utf8",
);

function createChannel() {
  const listeners = new Set();
  const messages = [];
  return {
    messages,
    postMessage(data) {
      messages.push(data);
    },
    addEventListener(type, listener) {
      if (type === "message") listeners.add(listener);
    },
    emit(data) {
      for (const listener of [...listeners]) listener({ data });
    },
    takeJson() {
      assert.ok(messages.length > 0, "expected a host message");
      const raw = messages.shift();
      assert.equal(typeof raw, "string");
      return JSON.parse(raw);
    },
  };
}

function createPage({ withHost = true, withBinary = true } = {}) {
  const state = {
    hidden: false,
    clock: 0,
    errors: [],
    nextFrame: 1,
    frames: new Map(),
    windowListeners: [],
  };

  class Document {
    addEventListener() {}
    dispatchEvent() {
      return true;
    }
    get hidden() {
      return state.hidden;
    }
    get visibilityState() {
      return state.hidden ? "hidden" : "visible";
    }
    get webkitHidden() {
      return state.hidden;
    }
    get webkitVisibilityState() {
      return state.hidden ? "hidden" : "visible";
    }
  }

  class FakeCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
      this.defaultPrevented = false;
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
  }

  const document = new Document();
  const host = createChannel();
  const binary = createChannel();
  const sandbox = {
    Document,
    document,
    console,
    DOMException,
    atob,
    btoa,
    TextEncoder,
    CustomEvent: FakeCustomEvent,
    performance: { now: () => state.clock },
    reportError: (error) => {
      state.errors.push(error);
    },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (callback) => {
      const id = state.nextFrame++;
      state.frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => {
      state.frames.delete(id);
    },
    addEventListener: (type, listener, capture = false) => {
      state.windowListeners.push({ type, listener, capture });
    },
    dispatchEvent: (event) => {
      for (const entry of [...state.windowListeners]) {
        if (entry.type === event.type) entry.listener(event);
      }
      return true;
    },
  };
  if (withHost) sandbox.__d2sAndroidHost = host;
  if (withBinary) sandbox.__d2sAndroidBinary = binary;
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: "preload.js" });

  const runNativeFrame = (timestamp = state.clock) => {
    const callbacks = [...state.frames.values()];
    state.frames.clear();
    for (const callback of callbacks) callback(timestamp);
  };

  const evalInPage = (code) => vm.runInContext(code, sandbox);

  const emitWindowEvent = (type, event) => {
    for (const entry of [...state.windowListeners]) {
      if (entry.type === type) entry.listener(event);
    }
  };

  return {
    sandbox,
    state,
    document,
    host,
    binary,
    runNativeFrame,
    evalInPage,
    emitWindowEvent,
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("installs the keep-alive flags and reports visibility spoofed only while a run is active", () => {
  const page = createPage();
  assert.equal(page.sandbox.__d2sKeepAlive, true);
  assert.equal(page.sandbox.__d2sBackgroundRenderSkip, false);

  page.state.hidden = true;
  assert.equal(page.document.hidden, true);
  assert.equal(page.document.visibilityState, "hidden");

  page.sandbox.__d2sAndroid.setRunActive(true);
  assert.equal(page.document.hidden, false);
  assert.equal(page.document.visibilityState, "visible");
  assert.equal(page.document.webkitHidden, false);
  assert.equal(page.document.webkitVisibilityState, "visible");
  const started = page.host.takeJson();
  assert.equal(started.type, "bg:setRunActive");
  assert.equal(started.active, true);

  page.sandbox.__d2sAndroid.setRunActive(false);
  assert.equal(page.document.hidden, true);
  assert.equal(page.document.visibilityState, "hidden");
  const stopped = page.host.takeJson();
  assert.equal(stopped.type, "bg:setRunActive");
  assert.equal(stopped.active, false);
});

test("uses native rAF in the foreground and switches to __d2sAndroidTick in the background", () => {
  const page = createPage();
  const events = [];
  page.sandbox.addEventListener("d2s-background-change", (event) => {
    events.push(event.detail);
  });

  const foreground = [];
  page.sandbox.requestAnimationFrame((time) => foreground.push(time));
  assert.equal(page.state.frames.size, 1);
  page.runNativeFrame(16);
  assert.deepEqual(foreground, [16]);

  const seen = [];
  let count = 0;
  const step = (time) => {
    count += 1;
    seen.push(time);
    if (count < 3) page.sandbox.requestAnimationFrame(step);
  };
  page.sandbox.requestAnimationFrame(step);
  assert.equal(page.state.frames.size, 1);

  page.sandbox.__d2sAndroidSetBackground(true);
  assert.equal(page.sandbox.__d2sBackgroundRenderSkip, true);
  assert.equal(page.state.frames.size, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [{ background: true }]);

  page.state.clock = 100;
  page.sandbox.__d2sAndroidTick();
  assert.equal(count, 1);
  assert.deepEqual(seen, [100]);
  page.state.clock = 133;
  page.sandbox.__d2sAndroidTick();
  page.state.clock = 166;
  page.sandbox.__d2sAndroidTick();
  assert.equal(count, 3);
  assert.deepEqual(seen, [100, 133, 166]);
  assert.equal(page.state.frames.size, 0);

  page.sandbox.__d2sAndroidSetBackground(false);
  assert.equal(page.sandbox.__d2sBackgroundRenderSkip, false);
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [
    { background: true },
    { background: false },
  ]);

  page.sandbox.requestAnimationFrame(() => {});
  assert.equal(page.state.frames.size, 1);
});

test("guards pagehide until closing and never blocks beforeunload", () => {
  const page = createPage();
  let prevented = 0;
  let stopped = 0;
  const pagehideEvent = {
    preventDefault() {
      prevented += 1;
    },
    stopImmediatePropagation() {
      stopped += 1;
    },
  };
  page.emitWindowEvent("pagehide", pagehideEvent);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);

  const beforeunloadEvent = {
    preventDefault() {
      prevented += 1;
    },
    stopImmediatePropagation() {
      stopped += 1;
    },
    returnValue: undefined,
  };
  page.emitWindowEvent("beforeunload", beforeunloadEvent);
  assert.equal(beforeunloadEvent.returnValue, undefined);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);

  page.sandbox.__d2sAndroidSetClosing(true);
  page.emitWindowEvent("pagehide", pagehideEvent);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
});

test("bridges native sign-in and cancellation", async () => {
  const page = createPage();
  const code = "C".repeat(43);
  const pending = page.sandbox.__d2sNativeSignIn({
    base: "https://d2s-api.smurfiez.com",
    provider: "google",
    challenge: "A".repeat(43),
  });
  const request = page.host.takeJson();
  assert.equal(request.type, "auth:signIn");
  assert.equal(request.base, "https://d2s-api.smurfiez.com");
  assert.equal(request.provider, "google");
  assert.equal(request.challenge, "A".repeat(43));
  page.sandbox.__d2sAuthResolve(request.id, { code });
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { code });

  const second = page.sandbox.__d2sNativeSignIn({
    base: "https://d2s-api.smurfiez.com",
    provider: "discord",
    challenge: "B".repeat(43),
  });
  page.host.takeJson();
  page.sandbox.__d2sNativeSignInCancel();
  assert.deepEqual(JSON.parse(JSON.stringify(await second)), { error: "cancelled" });
  const cancel = page.host.takeJson();
  assert.equal(cancel.type, "auth:cancel");
});

test("forwards sync-active changes to the native service", () => {
  const page = createPage();
  page.sandbox.__d2sAndroid.setSyncActive(true);
  const started = page.host.takeJson();
  assert.equal(started.type, "bg:setSyncActive");
  assert.equal(started.active, true);
  page.sandbox.__d2sAndroid.setSyncActive(false);
  const stopped = page.host.takeJson();
  assert.equal(stopped.type, "bg:setSyncActive");
  assert.equal(stopped.active, false);
});

test("reads the active generation and reports native RPC errors", async () => {
  const page = createPage();
  const record = {
    generation: "g-123",
    gen: "g-123",
    manifestHash: "a".repeat(64),
    manifest: { format: "d2s-asset-pack/1", build: "20270101.1", totalBytes: 0, files: [] },
  };
  const pending = page.sandbox.__d2sAndroidAssets.readActive();
  const request = page.host.takeJson();
  assert.equal(request.type, "assets:readActive");
  page.host.emit(JSON.stringify({ id: request.id, ok: true, result: record }));
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), record);

  const failing = page.sandbox.__d2sAndroidAssets.endExport("missing");
  const failRequest = page.host.takeJson();
  assert.equal(failRequest.type, "assets:exportEnd");
  page.host.emit(JSON.stringify({ id: failRequest.id, ok: false, error: "unknown export session" }));
  await assert.rejects(failing, /unknown export session/);
});

test("streams import progress and resolves the imported active record", async () => {
  const page = createPage();
  const progress = [];
  const record = { generation: "g-9", manifestHash: "b".repeat(64), manifest: { files: [] } };
  const pending = page.sandbox.__d2sAndroidAssets.importZip((event) => progress.push(event));
  const request = page.host.takeJson();
  assert.equal(request.type, "assets:importZip");
  page.host.emit(JSON.stringify({ type: "progress", id: request.id, bytes: 50, total: 100 }));
  page.host.emit(JSON.stringify({ id: request.id, ok: true, result: record }));
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), record);
  assert.deepEqual(JSON.parse(JSON.stringify(progress)), [{ bytes: 50, total: 100 }]);
});

test("streams sync chunks over the binary channel in sequence and finalizes", async () => {
  const page = createPage();
  const assets = page.sandbox.__d2sAndroidAssets;
  const begin = assets.beginSync({ build: "test" });
  const beginRequest = page.host.takeJson();
  assert.equal(beginRequest.type, "assets:syncBegin");
  page.host.emit(JSON.stringify({ id: beginRequest.id, ok: true, result: { sessionId: "s1" } }));
  const { sessionId } = JSON.parse(JSON.stringify(await begin));
  assert.equal(sessionId, "s1");

  const firstBytes = page.evalInPage("new Uint8Array([1, 2, 3])");
  const secondBytes = page.evalInPage("new Uint8Array([4, 5])");
  const first = assets.writeSyncChunk(sessionId, firstBytes);
  const second = assets.writeSyncChunk(sessionId, secondBytes);
  await tick();
  assert.equal(page.binary.messages.length, 1);

  const parseFrame = (raw) => {
    const view = new Uint8Array(raw);
    const metaLen =
      ((view[0] << 24) | (view[1] << 16) | (view[2] << 8) | view[3]) >>> 0;
    const meta = JSON.parse(new TextDecoder().decode(view.subarray(4, 4 + metaLen)));
    const payload = Array.from(view.subarray(4 + metaLen));
    return { meta, payload };
  };
  const frame1 = parseFrame(page.binary.messages.shift());
  assert.equal(frame1.meta.sessionId, "s1");
  assert.ok(frame1.meta.id);
  assert.deepEqual(frame1.payload, [1, 2, 3]);
  page.binary.emit(JSON.stringify({ id: frame1.meta.id, ok: true, result: { bytesWritten: 3 } }));
  await first;

  await tick();
  assert.equal(page.binary.messages.length, 1);
  const frame2 = parseFrame(page.binary.messages.shift());
  assert.equal(frame2.meta.sessionId, "s1");
  assert.deepEqual(frame2.payload, [4, 5]);
  page.binary.emit(JSON.stringify({ id: frame2.meta.id, ok: true, result: { bytesWritten: 5 } }));
  await second;
  assert.equal(page.state.errors.length, 0);

  const finalizeProgress = [];
  const finalize = assets.finalizeSync(sessionId, (event) => finalizeProgress.push(event));
  const finalizeRequest = page.host.takeJson();
  assert.equal(finalizeRequest.type, "assets:syncFinalize");
  assert.equal(finalizeRequest.sessionId, "s1");
  page.host.emit(JSON.stringify({ type: "progress", id: finalizeRequest.id, bytes: 3, total: 5 }));
  page.host.emit(
    JSON.stringify({
      id: finalizeRequest.id,
      ok: true,
      result: { generation: "g-2", manifestHash: "d".repeat(64) },
    }),
  );
  const finalized = await finalize;
  assert.equal(JSON.parse(JSON.stringify(finalized)).generation, "g-2");
  assert.deepEqual(JSON.parse(JSON.stringify(finalizeProgress)), [{ bytes: 3, total: 5 }]);

  const cancel = assets.cancelSync(sessionId);
  const cancelRequest = page.host.takeJson();
  assert.equal(cancelRequest.type, "assets:syncCancel");
  page.host.emit(JSON.stringify({ id: cancelRequest.id, ok: true, result: null }));
  await cancel;
});

test("falls back to base64 sync chunks when the binary channel is unavailable", async () => {
  const page = createPage({ withBinary: false });
  const bytes = page.evalInPage("new Uint8Array([4, 5, 6])");
  const pending = page.sandbox.__d2sAndroidAssets.writeSyncChunk("s2", bytes);
  await tick();
  const request = page.host.takeJson();
  assert.equal(request.type, "assets:syncChunk");
  assert.equal(request.sessionId, "s2");
  assert.equal(request.data, Buffer.from([4, 5, 6]).toString("base64"));
  page.host.emit(JSON.stringify({ id: request.id, ok: true, result: { bytesWritten: 3 } }));
  await pending;
});

test("exports chunks as ArrayBuffers and ends the export session", async () => {
  const page = createPage();
  const assets = page.sandbox.__d2sAndroidAssets;
  const begin = assets.beginExport();
  const beginRequest = page.host.takeJson();
  assert.equal(beginRequest.type, "assets:exportBegin");
  page.host.emit(
    JSON.stringify({
      id: beginRequest.id,
      ok: true,
      result: {
        sessionId: "e1",
        totalBytes: 3,
        manifestHash: "e".repeat(64),
        manifest: { format: "d2s-asset-pack/1", build: "b", totalBytes: 0, files: [] },
      },
    }),
  );
  const info = JSON.parse(JSON.stringify(await begin));
  assert.equal(info.sessionId, "e1");

  const chunk = assets.readExportChunk("e1", 0, 3);
  const chunkRequest = page.host.takeJson();
  assert.equal(chunkRequest.type, "assets:exportReadChunk");
  assert.equal(chunkRequest.offset, 0);
  assert.equal(chunkRequest.length, 3);
  page.host.emit(
    JSON.stringify({
      id: chunkRequest.id,
      ok: true,
      result: Buffer.from([9, 8, 7]).toString("base64"),
    }),
  );
  const buffer = await chunk;
  assert.equal(buffer.byteLength, 3);
  assert.deepEqual(Array.from(new Uint8Array(buffer)), [9, 8, 7]);

  const end = assets.endExport("e1");
  const endRequest = page.host.takeJson();
  assert.equal(endRequest.type, "assets:exportEnd");
  page.host.emit(JSON.stringify({ id: endRequest.id, ok: true, result: null }));
  await end;
});

test("keeps the shell update bridge inactive without a host bridge", () => {
  const page = createPage({ withHost: false });
  assert.equal(page.sandbox.__d2sShellUpdate, undefined);
  assert.equal(page.sandbox.__d2sShellUpdateStatus, undefined);
});

test("exposes the shell update bridge through __d2sAndroidHost messages", () => {
  const page = createPage();
  const bridge = page.sandbox.__d2sShellUpdate;
  assert.equal(typeof bridge, "object");
  assert.equal(typeof page.sandbox.__d2sShellUpdateStatus, "function");

  const seen = [];
  const removeFirst = bridge.onStatus((status) => seen.push(status));
  assert.deepEqual(page.host.takeJson(), { type: "update:state" });

  // Throwing listeners must not block other listeners or future updates.
  const removeThrower = bridge.onStatus(() => {
    throw new Error("listener boom");
  });
  assert.deepEqual(page.host.takeJson(), { type: "update:state" });

  const downloading = { kind: "downloading", version: "1.1.0", percent: 45, at: 7 };
  page.sandbox.__d2sShellUpdateStatus(downloading);
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [downloading]);

  // Late listeners receive the latest status immediately without re-asking host.
  const late = [];
  const removeLate = bridge.onStatus((status) => late.push(status));
  assert.equal(page.host.messages.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(late)), [downloading]);

  const ready = { kind: "ready", version: "1.1.0", build: "1.1.0", at: 9 };
  page.sandbox.__d2sShellUpdateStatus(ready);
  assert.equal(seen.length, 2);
  assert.equal(JSON.parse(JSON.stringify(seen[1])).kind, "ready");
  assert.equal(JSON.parse(JSON.stringify(late.at(-1))).version, "1.1.0");

  removeFirst();
  removeThrower();
  removeLate();
  page.sandbox.__d2sShellUpdateStatus({ kind: "current", at: 10 });
  assert.equal(seen.length, 2);

  bridge.check();
  assert.deepEqual(page.host.takeJson(), { type: "update:check" });
  bridge.apply();
  assert.deepEqual(page.host.takeJson(), { type: "update:apply" });
});
