import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SOURCE = readFileSync(
  new URL("../src/bun/preload.js", import.meta.url),
  "utf8",
);

// Minimal DOM/timer harness: just enough of Document, rAF, timers and the
// Electrobun host-message bridge for the preload, with a controllable "native"
// visibility and frame clock.
function createPage({ picker = false, host = false, location = "https://d2s.smurfiez.com/play/", webgl = null, readyState = "loading" } = {}) {
  const state = {
    hidden: false,
    clock: 0,
    nextTimer: 1,
    timers: new Map(),
    nativeFrames: new Map(),
    nextFrame: 1,
    errors: [],
    requests: [],
    windowListeners: [],
  };

  class Document {
    constructor() {
      this.listeners = [];
      this.readyState = readyState;
    }
    createElement(name) {
      assert.equal(name, "canvas");
      return webgl ? { getContext: () => webgl } : { getContext: () => null };
    }
    addEventListener(type, listener, capture = false) {
      this.listeners.push({ type, listener, capture });
    }
    dispatchVisibilityChange() {
      for (const { type, listener } of this.listeners) {
        if (type === "visibilitychange") listener();
      }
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

  const document = new Document();
  const sandbox = {
    Document,
    document,
    location: new URL(location),
    console,
    DOMException,
    atob,
    performance: { now: () => state.clock },
    reportError: (error) => {
      state.errors.push(error);
    },
    setTimeout(callback, delay = 0) {
      const id = state.nextTimer++;
      state.timers.set(id, { callback, due: state.clock + delay });
      return id;
    },
    clearTimeout(id) {
      state.timers.delete(id);
    },
  };
  if (picker || host) {
    sandbox.__electrobunSendToHost = (message) => state.requests.push(message);
  }
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.addEventListener = (type, listener, capture = false) => {
    state.windowListeners.push({ type, listener, capture });
  };
  sandbox.requestAnimationFrame = (callback) => {
    const id = state.nextFrame++;
    state.nativeFrames.set(id, callback);
    return id;
  };
  sandbox.cancelAnimationFrame = (id) => {
    state.nativeFrames.delete(id);
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: "preload.js" });

  const advance = (ms) => {
    const target = state.clock + ms;
    for (;;) {
      let next = null;
      for (const [id, timer] of state.timers) {
        if (timer.due <= target && (!next || timer.due < next.timer.due)) {
          next = { id, timer };
        }
      }
      if (!next) break;
      state.timers.delete(next.id);
      state.clock = next.timer.due;
      next.timer.callback();
    }
    state.clock = target;
  };

  const runNativeFrame = (timestamp = state.clock) => {
    const frames = [...state.nativeFrames.values()];
    state.nativeFrames.clear();
    for (const callback of frames) callback(timestamp);
  };

  const setHidden = (hidden) => {
    state.hidden = hidden;
    document.dispatchVisibilityChange();
  };

  const takeRequest = () => {
    const request = state.requests.shift();
    assert.ok(request, "expected a host-message request");
    // Requests are created in the VM realm; copy to this realm for deepEqual.
    return JSON.parse(JSON.stringify(request));
  };

  const reply = (request, payload) => {
    sandbox.__d2sPickerResolve(request.id, payload);
  };

  return {
    sandbox,
    state,
    document,
    advance,
    runNativeFrame,
    setHidden,
    takeRequest,
    reply,
  };
}

test("keeps the browser context menu shut without stopping the page's own handlers", () => {
  const page = createPage();
  const entries = page.document.listeners.filter((entry) => entry.type === "contextmenu");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].capture, true);
  let stopped = false;
  const event = {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
  };
  entries[0].listener(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(stopped, false);
});

test("marks the page as the Electrobun shell even without a host bridge", () => {
  const page = createPage();
  assert.equal(page.sandbox.__d2sElectrobunShell, true);
});

test("reports the page as visible even when the native view is hidden", () => {
  const page = createPage();
  page.setHidden(true);
  assert.equal(page.document.hidden, false);
  assert.equal(page.document.visibilityState, "visible");
  assert.equal(page.document.webkitHidden, false);
  assert.equal(page.document.webkitVisibilityState, "visible");
  assert.equal(page.sandbox.__d2sKeepAlive, true);
});

test("uses native requestAnimationFrame while visible", () => {
  const page = createPage();
  const calls = [];
  page.sandbox.requestAnimationFrame((time) => calls.push(time));
  assert.equal(page.state.nativeFrames.size, 1);
  assert.deepEqual(calls, []);
  page.runNativeFrame(42);
  assert.deepEqual(calls, [42]);
});

test("coalesces multiple visible callbacks into one native frame", () => {
  const page = createPage();
  const calls = [];
  page.sandbox.requestAnimationFrame(() => calls.push("a"));
  page.sandbox.requestAnimationFrame(() => calls.push("b"));
  assert.equal(page.state.nativeFrames.size, 1);
  page.runNativeFrame(10);
  assert.deepEqual(calls, ["a", "b"]);
});

test("pumps requestAnimationFrame from a 60 Hz timer while hidden", () => {
  const page = createPage();
  page.setHidden(true);
  const times = [];
  const tick = (time) => {
    times.push(time);
    if (times.length < 4) page.sandbox.requestAnimationFrame(tick);
  };
  page.sandbox.requestAnimationFrame(tick);
  assert.equal(page.state.nativeFrames.size, 0);
  page.advance(80);
  assert.equal(times.length, 4);
  assert.equal(page.document.hidden, false);
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  for (const gap of gaps) assert.ok(Math.abs(gap - 1000 / 60) < 0.01, `gap ${gap}`);
});

test("switches a pending native frame to the timer pump when hidden", () => {
  const page = createPage();
  const calls = [];
  page.sandbox.requestAnimationFrame(() => calls.push("ran"));
  assert.equal(page.state.nativeFrames.size, 1);
  page.setHidden(true);
  assert.equal(page.state.nativeFrames.size, 0);
  page.advance(20);
  assert.deepEqual(calls, ["ran"]);
});

test("cancels queued callbacks and stops an idle timer pump", () => {
  const page = createPage();
  const calls = [];
  page.sandbox.requestAnimationFrame(() => calls.push("visible"));
  page.runNativeFrame(1);
  assert.deepEqual(calls, ["visible"]);
  calls.length = 0;

  const hiddenFirst = page.sandbox.requestAnimationFrame(() => calls.push("first"));
  page.setHidden(true);
  const second = page.sandbox.requestAnimationFrame(() => calls.push("second"));
  page.sandbox.cancelAnimationFrame(hiddenFirst);
  page.advance(20);
  assert.deepEqual(calls, ["second"]);

  page.sandbox.cancelAnimationFrame(second);
  const third = page.sandbox.requestAnimationFrame(() => calls.push("third"));
  page.sandbox.cancelAnimationFrame(third);
  assert.equal(page.state.timers.size, 0);
  page.advance(100);
  assert.deepEqual(calls, ["second"]);
});

test("switches back to native frames when the page becomes visible", () => {
  const page = createPage();
  const calls = [];
  page.setHidden(true);
  const tick = (time) => {
    calls.push(time);
    if (calls.length < 2) page.sandbox.requestAnimationFrame(tick);
  };
  page.sandbox.requestAnimationFrame(tick);
  page.advance(17);
  assert.equal(calls.length, 1);

  page.setHidden(false);
  assert.equal(page.state.timers.size, 0);
  assert.equal(page.state.nativeFrames.size, 1);
  page.advance(100);
  assert.equal(calls.length, 1);
  page.runNativeFrame(200);
  assert.deepEqual(calls, [calls[0], 200]);
});

test("a throwing callback does not stop the rest of the frame", () => {
  const page = createPage();
  const calls = [];
  const boom = new Error("boom");
  page.sandbox.requestAnimationFrame(() => {
    throw boom;
  });
  page.sandbox.requestAnimationFrame(() => calls.push("after"));
  page.runNativeFrame(5);
  assert.deepEqual(calls, ["after"]);
  assert.deepEqual(page.state.errors, [boom]);
});

test("callbacks scheduled inside a frame run on the next frame", () => {
  const page = createPage();
  const calls = [];
  page.sandbox.requestAnimationFrame(() => {
    calls.push("outer");
    page.sandbox.requestAnimationFrame(() => calls.push("inner"));
  });
  page.runNativeFrame(1);
  assert.deepEqual(calls, ["outer"]);
  assert.equal(page.state.nativeFrames.size, 1);
  page.runNativeFrame(2);
  assert.deepEqual(calls, ["outer", "inner"]);
});

test("showDirectoryPicker bridges to the host and builds a lazy directory handle", async () => {
  const page = createPage({ picker: true });
  assert.equal(typeof page.sandbox.showDirectoryPicker, "function");
  const picking = page.sandbox.showDirectoryPicker();
  const pickRequest = page.takeRequest();
  assert.deepEqual(pickRequest, { d2sPicker: 1, id: 1, op: "pickFolder" });
  page.reply(pickRequest, { ok: true, value: { handleId: 7, name: "Diablo II" } });
  const root = await picking;
  assert.equal(root.kind, "directory");
  assert.equal(root.name, "Diablo II");

  const keys = root.keys();
  const keyNext = keys.next();
  const listRequest = page.takeRequest();
  assert.deepEqual(listRequest, { d2sPicker: 1, id: 2, op: "list", handleId: 7, path: "" });
  page.reply(listRequest, {
    ok: true,
    value: [
      { name: "d2data.mpq", kind: "file" },
      { name: "Data", kind: "directory" },
    ],
  });
  assert.deepEqual((await keyNext).value, "d2data.mpq");

  const file = await root.getFileHandle("d2data.mpq");
  const getting = file.getFile();
  const statRequest = page.takeRequest();
  assert.deepEqual(statRequest, {
    d2sPicker: 1,
    id: 3,
    op: "stat",
    handleId: 7,
    path: "d2data.mpq",
  });
  page.reply(statRequest, { ok: true, value: 5 });
  const handle = await getting;
  assert.equal(handle.size, 5);

  const reading = handle.slice(1, 4).arrayBuffer();
  const readRequest = page.takeRequest();
  assert.deepEqual(readRequest, {
    d2sPicker: 1,
    id: 4,
    op: "read",
    handleId: 7,
    path: "d2data.mpq",
    offset: 1,
    length: 3,
  });
  page.reply(readRequest, { ok: true, value: Buffer.from("bcd").toString("base64") });
  const bytes = new Uint8Array(await reading);
  assert.deepEqual([...bytes], [98, 99, 100]);

  const sub = await root.getDirectoryHandle("Data");
  assert.equal(sub.kind, "directory");
  assert.equal(sub.name, "Data");
});

test("showDirectoryPicker rejects with AbortError when the dialog is cancelled", async () => {
  const page = createPage({ picker: true });
  const picking = page.sandbox.showDirectoryPicker();
  const request = page.takeRequest();
  page.reply(request, { ok: false, name: "AbortError", message: "cancelled" });
  await assert.rejects(picking, (error) => error.name === "AbortError");
});

test("host file errors surface as DOMExceptions with the same name", async () => {
  const page = createPage({ picker: true });
  const picking = page.sandbox.showDirectoryPicker();
  page.reply(page.takeRequest(), { ok: true, value: { handleId: 3, name: "install" } });
  const handle = await picking;
  const file = await handle.getFileHandle("missing.mpq");
  const getting = file.getFile();
  const statRequest = page.takeRequest();
  page.reply(statRequest, { ok: false, name: "NotFoundError", message: "missing" });
  await assert.rejects(getting, (error) => error.name === "NotFoundError");
});

test("rejects entry names that would escape the directory", async () => {
  const page = createPage({ picker: true });
  const picking = page.sandbox.showDirectoryPicker();
  page.reply(page.takeRequest(), { ok: true, value: { handleId: 2, name: "install" } });
  const handle = await picking;
  await assert.rejects(handle.getFileHandle("../secret"), (error) => error.name === "TypeError");
  await assert.rejects(handle.getDirectoryHandle("a/b"), (error) => error.name === "TypeError");
});

test("picker bridge stays inactive without an Electrobun host bridge", () => {
  const page = createPage();
  assert.equal(page.sandbox.__d2sPickerResolve, undefined);
  assert.equal(page.sandbox.__d2sElectrobunSignIn, undefined);
  assert.equal(page.sandbox.__d2sElectrobunSignInCancel, undefined);
  assert.equal(page.sandbox.__d2sShellUpdate, undefined);
  assert.equal(page.sandbox.__d2sShellUpdateStatus, undefined);
});

test("exposes the shell update bridge through host messages", () => {
  const page = createPage({ host: true });
  const bridge = page.sandbox.__d2sShellUpdate;
  assert.equal(typeof bridge, "object");
  assert.equal(typeof page.sandbox.__d2sShellUpdateStatus, "function");

  // First listener asks the host to replay the last status.
  const seen = [];
  const removeFirst = bridge.onStatus((status) => seen.push(["first", status]));
  assert.deepEqual(page.takeRequest(), { type: "d2s:update:state" });

  // Replay arrives to every listener; a throwing listener does not stop others.
  const thrower = bridge.onStatus(() => {
    throw new Error("listener boom");
  });
  bridge.onStatus(() => {
    throw new Error("listener boom");
  });
  // The two throwers also asked for state once until a status is cached.
  page.takeRequest();
  page.takeRequest();
  const downloading = { kind: "downloading", percent: 0, at: 7 };
  page.sandbox.__d2sShellUpdateStatus(downloading);
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [["first", downloading]]);

  // A listener registered after a status arrived gets it immediately.
  const late = [];
  bridge.onStatus((status) => late.push(status));
  assert.deepEqual(JSON.parse(JSON.stringify(late)), [downloading]);

  const ready = { kind: "ready", build: "v2", at: 9 };
  page.sandbox.__d2sShellUpdateStatus(ready);
  assert.equal(seen.length, 2);
  assert.equal(JSON.parse(JSON.stringify(seen[1][1])).kind, "ready");
  assert.equal(JSON.parse(JSON.stringify(late.at(-1))).build, "v2");

  // Unsubscribe stops further notifications.
  removeFirst();
  page.sandbox.__d2sShellUpdateStatus({ kind: "current", at: 10 });
  assert.equal(seen.length, 2);
  thrower();

  bridge.check();
  assert.deepEqual(page.takeRequest(), { type: "d2s:update:check" });
  bridge.apply();
  assert.deepEqual(page.takeRequest(), { type: "d2s:update:apply" });
});

test("startup probe accepts hardware D3D11 and known software reports it guarded", () => {
  for (const renderer of [
    "ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11on12 vs_5_0 ps_5_0)",
    "ANGLE (AMD, AMD Radeon RX 7800 XT Direct3D11 vs_5_0 ps_5_0)",
  ]) {
    const page = createPage({ webgl: {
      getExtension: (name) => name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 1 } : null,
      getParameter: () => renderer,
    }, host: true });
    page.state.windowListeners.find((entry) => entry.type === "load").listener();
    assert.deepEqual(page.takeRequest(), { d2sGpu: 1, kind: "startup", webgl: true, renderer });
    assert.equal(page.state.requests.length, 0);
  }
  const software = createPage({ webgl: {
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
    getParameter: () => "Google SwiftShader",
  }, host: true });
  software.state.windowListeners.find((entry) => entry.type === "load").listener();
  assert.deepEqual(software.takeRequest(), { d2sGpu: 1, kind: "startup", webgl: false, renderer: "Google SwiftShader" });
  const unrecognized = createPage({ webgl: {
    getExtension: () => null,
    getParameter: () => "unreachable",
  }, host: true });
  unrecognized.state.windowListeners.find((entry) => entry.type === "load").listener();
  assert.equal(unrecognized.state.requests.length, 0);
});

test("startup probe treats unknown live-context diagnostics as inconclusive", () => {
  for (const webgl of [
    { getExtension: () => { throw new Error("blocked"); } },
    { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => { throw new Error("blocked"); } },
    { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => "" },
  ]) {
    const page = createPage({ host: true, webgl });
    page.state.windowListeners.find((entry) => entry.type === "load").listener();
    assert.equal(page.state.requests.length, 0);
  }
  for (const location of [
    "https://d2s.smurfiez.com/auth?returnTo=/play/",
    "https://d2s-smurfiez.com/play/",
    "https://d2s.smurfiez.com.evil.example/play/",
    "file:///C:/play/index.html",
  ]) {
    const page = createPage({ host: true, location });
    assert.equal(page.state.windowListeners.filter((entry) => entry.type === "load").length, 0, `${location}: ${page.state.windowListeners.map((entry) => String(entry.type)).join(",")}`);
    assert.equal(page.state.requests.length, 0);
  }
});

test("complete-page probe is deferred once and its disposal is not a crash", () => {
  let losses = 0;
  let marker;
  const page = createPage({ host: true, readyState: "complete", webgl: {
    getExtension: (name) => {
      if (name === "WEBGL_debug_renderer_info") return { UNMASKED_RENDERER_WEBGL: 1 };
      if (name === "WEBGL_lose_context") return { loseContext() { losses++; } };
      return null;
    },
    getParameter: () => "x".repeat(1000),
  } });
  assert.equal(page.state.requests.length, 0);
  page.advance(0);
  const request = page.takeRequest();
  assert.equal(request.d2sGpu, 1);
  assert.equal(request.kind, "startup");
  assert.equal(request.renderer.length, 240);
  assert.equal(losses, 1);
  const lossesEvent = page.state.windowListeners.find((entry) => entry.type === "webglcontextlost");
  lossesEvent.listener({ target: { __d2sStartupProbe: true } });
  assert.equal(page.state.requests.length, 0);
  // The diagnostics marker never becomes a page-facing object or RPC.
  marker = page.sandbox.__d2sStartupProbe;
  assert.equal(marker, undefined);
});

test("reports lost WebGL contexts for GPU crash fallback, debounced", () => {
  const page = createPage({ host: true });
  const entries = page.state.windowListeners.filter((entry) => entry.type === "webglcontextlost");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].capture, true);
  entries[0].listener({});
  assert.deepEqual(page.takeRequest(), { d2sGpu: 1, kind: "context-lost" });
  entries[0].listener({});
  assert.equal(page.state.requests.length, 0);
  page.advance(1000);
  entries[0].listener({});
  assert.deepEqual(page.takeRequest(), { d2sGpu: 1, kind: "context-lost" });
});

test("exposes the native sign-in bridge and resolves host replies", async () => {
  const page = createPage({ host: true });
  assert.equal(typeof page.sandbox.__d2sElectrobunSignIn, "function");
  assert.equal(typeof page.sandbox.__d2sElectrobunSignInCancel, "function");

  const pending = page.sandbox.__d2sElectrobunSignIn({
    base: "https://d2s-api.smurfiez.com",
    provider: "google",
    challenge: "challenge",
  });
  const request = page.takeRequest();
  assert.deepEqual(request, {
    d2sAuth: 1,
    id: 1,
    op: "signIn",
    base: "https://d2s-api.smurfiez.com",
    provider: "google",
    challenge: "challenge",
  });
  page.sandbox.__d2sAuthResolve(request.id, { code: "C".repeat(43) });
  assert.deepEqual(JSON.parse(JSON.stringify(await pending)), { code: "C".repeat(43) });

  const failed = page.sandbox.__d2sElectrobunSignIn({
    base: "https://d2s-api.smurfiez.com",
    provider: "passkey",
    challenge: "challenge",
  });
  const second = page.takeRequest();
  page.sandbox.__d2sAuthResolve(second.id, { error: "cancelled" });
  assert.deepEqual(JSON.parse(JSON.stringify(await failed)), { error: "cancelled" });

  const rejected = page.sandbox.__d2sElectrobunSignIn(null);
  assert.deepEqual(JSON.parse(JSON.stringify(await rejected)), { error: "failed" });

  page.sandbox.__d2sElectrobunSignInCancel();
  assert.deepEqual(page.takeRequest(), { d2sAuth: 1, op: "cancel" });
});
