import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";
import { createOnline } from "../shim/online.js";
import { detectClientTamper } from "../shim/ws-run-client.js";
import { createWsTransport, decodeFrameBytes } from "../shim/ws-transport.js";
import { installAppBridge } from "../shim/bridge-app.js";
import { installUpdateBridge } from "../shim/bridge-update.js";
import { installDesktopBridge } from "../shim/bridge-desktop.js";
import { createSetupDeps } from "../shim/extract/setup-deps.js";
import { installTouch } from "../shim/touch.js";
import { initShim, initSetup } from "../shim/index.js";
import { createReplayManager } from "../shim/replay-manager.js";
import { createAndroidPackWorker } from "../shim/android-pack-worker.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();
const ACTIVE = { build: "build-1", manifestHash: "hash-1", gen: "g-1", at: 123 };

const flush = async (ms = 10) => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, ms));
};

async function waitFor(predicate, tries = 200) {
  for (let i = 0; i < tries; i++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.ok(await predicate());
}

function makeBackend(initial = {}) {
  const calls = [];
  const puts = [];
  return {
    calls,
    puts,
    async loadAll() {
      calls.push("loadAll");
      return initial;
    },
    async put(key, value) {
      calls.push(["put", key]);
      puts.push([key, value]);
    },
  };
}

function makeRoot(active) {
  const state = { files: new Map(), dirs: new Set([""]) };
  if (active !== undefined) {
    state.dirs.add("d2");
    const text = typeof active === "string" ? active : JSON.stringify(active);
    state.files.set("d2/active.json", enc.encode(text));
  }
  return fakeDirHandle(state);
}

function makeTarget({ search = "", coarse = false, build = "build-1", apiBase = "https://api.example", android = false, androidAssets = null } = {}) {
  const target = {
    __d2Build: build,
    __d2ApiBase: apiBase,
    matchMedia: (query) => ({ matches: coarse && /pointer\s*:\s*coarse/.test(query), media: query }),
    location: {
      search,
      origin: "http://127.0.0.1:5299",
      assigned: null,
      assign(path) {
        this.assigned = path;
      },
    },
    document: { fakeDocument: true },
    navigator: { language: "en-US", languages: ["en-US"] },
    performance: { memory: { usedJSHeapSize: 1234 } },
    close() {
      this.closed = true;
    },
  };
  if (android) target.__d2sAndroid = {};
  if (androidAssets) target.__d2sAndroidAssets = androidAssets;
  return target;
}

function recordingInstallers(calls) {
  return {
    installUpdateBridge(target) {
      calls.push(["update", target]);
      return installUpdateBridge(target);
    },
    installAppBridge(target, deps) {
      calls.push(["app", target, deps]);
      return installAppBridge(target, deps);
    },
    installDesktopBridge(target, deps) {
      calls.push(["desktop", target, deps]);
      return installDesktopBridge(target, deps);
    },
    installTouch(doc, opts) {
      calls.push(["touch", doc, opts]);
      return installTouch(doc, opts);
    },
    createSetupDeps(config) {
      calls.push(["setupDeps", config]);
      return createSetupDeps(config);
    },
  };
}

function fakeBackend() {
  return {
    loadAll: async () => ({}),
    put: async () => {},
  };
}

test("online request injects session bearer on handoff without overriding an explicit session", async () => {
  const mirror = createMirror(fakeBackend());
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, body: init.body });
    return {
      status: 200,
      ok: true,
      text: async () =>
        JSON.stringify({
          account: { id: "a" },
          session: { token: `tok-${requests.length}` },
        }),
    };
  };
  const online = createOnline({ mirror, fetch });

  await online.request("https://d2s.example", "build", "POST", "/v1/auth/handoff", {
    code: "the-code",
    verifier: "the-verifier",
  });
  assert.deepEqual(JSON.parse(requests[0].body), {
    code: "the-code",
    verifier: "the-verifier",
    session: "bearer",
  });
  assert.equal(online.token(), "tok-1");

  await online.request(
    "https://d2s.example",
    "build",
    "POST",
    "/v1/auth/handoff",
    JSON.stringify({ code: "c2", verifier: "v2" }),
  );
  assert.deepEqual(JSON.parse(requests[1].body), {
    code: "c2",
    verifier: "v2",
    session: "bearer",
  });
  assert.equal(online.token(), "tok-2");

  await online.request("https://d2s.example", "build", "POST", "/v1/auth/handoff", {
    code: "c3",
    verifier: "v3",
    session: "cookie",
  });
  assert.deepEqual(JSON.parse(requests[2].body), {
    code: "c3",
    verifier: "v3",
    session: "cookie",
  });
});

test("detectClientTamper accepts the Android keep-alive rAF pump", () => {
  assert.equal(
    detectClientTamper(
      {
        __d2sKeepAlive: true,
        __d2sNativeSignIn: () => {},
        requestAnimationFrame: () => 1,
      },
      { scripts: [] },
    ),
    undefined,
  );
  assert.deepEqual(
    detectClientTamper(
      {
        __d2sKeepAlive: true,
        __d2sNativeSignIn: () => {},
        requestAnimationFrame: () => 1,
        performance: { now: () => 0 },
      },
      { scripts: [] },
    ),
    { patched: ["performance.now"] },
  );
  assert.deepEqual(
    detectClientTamper(
      {
        __d2sKeepAlive: false,
        __d2sNativeSignIn: () => {},
        requestAnimationFrame: () => 1,
      },
      { scripts: [] },
    ),
    { patched: ["requestAnimationFrame"] },
  );
  assert.deepEqual(
    detectClientTamper(
      { __d2sKeepAlive: true, requestAnimationFrame: () => 1 },
      { scripts: [] },
    ),
    { patched: ["requestAnimationFrame"] },
  );
});

function makeEmitter() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
    count(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function makeSocketClass() {
  class FakeSocket {
    static instances = [];
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      FakeSocket.instances.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    send(data) {
      this.sent.push(data);
    }
    close() {
      this.readyState = 3;
    }
    drop() {
      this.readyState = 3;
      this.onclose?.({ code: 1006, reason: "gone" });
    }
  }
  return FakeSocket;
}

function makeScheduler() {
  const scheduled = [];
  return {
    scheduled,
    schedule(fn, ms) {
      scheduled.push({ fn, ms, cleared: false });
      return scheduled.length;
    },
    clearSchedule(id) {
      if (scheduled[id - 1]) scheduled[id - 1].cleared = true;
    },
  };
}

test("ws transport skips hidden reconnect timers and reconnects immediately when online or visible", async () => {
  const win = makeEmitter();
  const doc = makeEmitter();
  doc.hidden = true;
  const FakeSocket = makeSocketClass();
  const timers = makeScheduler();
  const transport = createWsTransport({
    wsUrl: "ws://test/ws-game",
    WebSocket: FakeSocket,
    getAuth: () => ({ token: "t", build: "b", lockId: "l", engineFamily: "browser" }),
    window: win,
    document: doc,
    schedule: timers.schedule,
    clearSchedule: timers.clearSchedule,
  });

  const first = transport.connect();
  first.catch(() => {});
  const sock1 = FakeSocket.instances[0];
  sock1.open();
  sock1.drop();
  await flush();
  assert.equal(FakeSocket.instances.length, 1, "hidden page schedules no reconnect");
  assert.equal(timers.scheduled.length, 1, "only the auth timeout was scheduled");

  doc.hidden = false;
  doc.dispatch("visibilitychange");
  assert.equal(FakeSocket.instances.length, 2, "visible page reconnects immediately");
  const sock2 = FakeSocket.instances[1];
  sock2.open();
  sock2.drop();
  await flush();
  const lastTimer = timers.scheduled.at(-1);
  assert.equal(lastTimer.ms, 1000, "backoff was reset to the initial 500ms step");

  win.dispatch("online");
  assert.equal(FakeSocket.instances.length, 3, "online event reconnects immediately");
  assert.equal(lastTimer.cleared, true, "pending reconnect timer was cleared");
  const sock3 = FakeSocket.instances[2];
  sock3.open();
  sock3.drop();
  await flush();
  assert.equal(timers.scheduled.at(-1).ms, 1000, "online reset the backoff");
  transport.close();
  assert.equal(win.count("online"), 0);
  assert.equal(doc.count("visibilitychange"), 0);
});

test("ws transport keeps reconnecting while hidden when Android keep-alive is active", async () => {
  const previous = globalThis.__d2sKeepAlive;
  try {
    globalThis.__d2sKeepAlive = true;
    const win = makeEmitter();
    const doc = makeEmitter();
    doc.hidden = true;
    const FakeSocket = makeSocketClass();
    const timers = makeScheduler();
    const transport = createWsTransport({
      wsUrl: "ws://test/ws-game",
      WebSocket: FakeSocket,
      getAuth: () => ({ token: "t", build: "b", lockId: "l", engineFamily: "browser" }),
      window: win,
      document: doc,
      schedule: timers.schedule,
      clearSchedule: timers.clearSchedule,
    });
    const connecting = transport.connect();
    connecting.catch(() => {});
    const sock = FakeSocket.instances[0];
    sock.open();
    sock.drop();
    await flush();
    assert.equal(timers.scheduled.at(-1).ms, 1000);
    transport.close();
  } finally {
    if (previous === undefined) delete globalThis.__d2sKeepAlive;
    else globalThis.__d2sKeepAlive = previous;
  }
});

test("replay manager aborts and drops an active job when free flips to false", async () => {
  const calls = [];
  let handlers = null;
  let terminated = 0;
  let clock = 0;
  const transport = {
    kit: async () => new Uint8Array(),
    lease: async () => {
      calls.push("lease");
      return { lease: "L1", job: { id: "job-1" }, due: 1e9 };
    },
    verdict: async (...args) => {
      calls.push(["verdict", ...args]);
      return {};
    },
    drop: async (id) => {
      calls.push(["drop", id]);
    },
  };
  const manager = createReplayManager({
    transport,
    spawn: (h) => {
      handlers = h;
      return {
        postMessage() {},
        terminate() {
          terminated += 1;
        },
      };
    },
    gate: { ok: () => true },
    now: () => clock,
    timers: { set: () => 1, clear: () => {} },
    log() {},
  });

  manager.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await flush();
  assert.equal(manager.pending(), 1);

  manager.setState({ free: false });
  await flush();
  assert.equal(manager.pending(), 0);
  assert.equal(terminated, 1);
  assert.deepEqual(
    calls.filter((entry) => Array.isArray(entry)),
    [["drop", "L1"]],
  );

  handlers.onMessage({ type: "verdict", verdict: { ok: true } });
  await flush();
  assert.equal(
    calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"),
    false,
  );

  manager.setState({ free: true });
  await flush();
  assert.equal(calls.filter((entry) => entry === "lease").length, 2);
  manager.stop();
  await flush();
});

test("app bridge disables background replays on phones and Android, keeps desktop on", () => {
  const results = [];
  const cases = [
    ["desktop", { matchMedia: () => ({ matches: false }) }],
    [
      "phone",
      { matchMedia: (q) => ({ matches: /pointer\s*:\s*coarse/.test(q) }) },
    ],
    [
      "phone-ua-fine-pointer",
      {
        navigator: {
          userAgent:
            "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
          platform: "Linux armv81",
          maxTouchPoints: 5,
        },
        matchMedia: (q) => ({ matches: /pointer\s*:\s*fine/.test(q) }),
      },
    ],
    [
      "iphone-ua",
      {
        navigator: {
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
          platform: "iPhone",
          maxTouchPoints: 5,
        },
        matchMedia: () => ({ matches: false }),
      },
    ],
    [
      "ipad-desktop",
      {
        navigator: {
          userAgent:
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
          platform: "MacIntel",
          maxTouchPoints: 5,
        },
        matchMedia: () => ({ matches: false }),
      },
    ],
    [
      "mobile-client-hint",
      {
        navigator: { userAgent: "Mozilla/5.0", userAgentData: { mobile: true } },
        matchMedia: () => ({ matches: false }),
      },
    ],
    ["android", { __d2sAndroid: {}, matchMedia: () => ({ matches: false }) }],
    [
      "hybrid-touch",
      {
        matchMedia: (q) => ({
          matches: /pointer\s*:\s*coarse/.test(q) || /pointer\s*:\s*fine/.test(q),
        }),
      },
    ],
  ];
  for (const [name, extra] of cases) {
    const mirror = createMirror(fakeBackend());
    const target = {
      ...extra,
      location: { assign() {} },
      close() {},
    };
    const seen = [];
    installAppBridge(target, {
      mirror,
      locale: () => "en-US",
      fullscreen: { is: () => false, set() {}, on() {} },
      online: { request: async () => ({}), signIn: async () => ({}), cancel() {} },
      replays: (state) => seen.push(state),
      facts: () => ({}),
      report: async () => ({}),
    });
    target.d2app.replays({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
    results.push([name, seen[0].on]);
  }
  assert.deepEqual(results, [
    ["desktop", true],
    ["phone", false],
    ["phone-ua-fine-pointer", false],
    ["iphone-ua", false],
    ["ipad-desktop", false],
    ["mobile-client-hint", false],
    ["android", false],
    ["hybrid-touch", true],
  ]);
});

test("initShim skips the replay manager and validator key on mobile", async () => {
  for (const [name, make] of [
    ["android", () => makeTarget({ android: true })],
    ["iphone-ua", () => makeTarget({})],
  ]) {
    const target = make();
    if (name === "iphone-ua") {
      target.navigator = {
        ...target.navigator,
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
        platform: "iPhone",
        maxTouchPoints: 5,
      };
    }
    target.crypto = globalThis.crypto;
    let idbOpened = 0;
    target.indexedDB = {
      open() {
        idbOpened += 1;
        throw new Error("replay key should not open IndexedDB");
      },
    };
    const calls = [];
    const fetchCalls = [];
    let spawned = 0;
    const ok = await initShim({
      root: makeRoot(ACTIVE),
      target,
      backend: makeBackend({ session: "tok-123" }),
      installers: recordingInstallers(calls),
      replay: {
        fetch: async (...args) => {
          fetchCalls.push(args);
          return { ok: true, status: 200, text: async () => "{}", arrayBuffer: async () => new ArrayBuffer(1) };
        },
        spawn() {
          spawned += 1;
          return { postMessage() {}, terminate() {} };
        },
      },
    });
    assert.equal(ok, true, name);
    await flush(20);
    target.d2app.replays({ on: true, free: true, server: "https://api.example", build: "b1", frameP95: 16 });
    await flush(20);
    assert.equal(idbOpened, 0, `${name}: no validator key`);
    assert.equal(fetchCalls.length, 0, `${name}: no replay requests`);
    assert.equal(spawned, 0, `${name}: no replay worker`);
  }
});

test("initShim boots from native Android assets without touching OPFS", async () => {
  const calls = [];
  const target = makeTarget({
    android: true,
    androidAssets: {
      async readActive() {
        return { build: "native-build", manifestHash: "hash-n", gen: "g-n", at: 456 };
      },
    },
  });
  let opfsTouched = 0;
  const poisonRoot = {
    async getDirectoryHandle() {
      opfsTouched += 1;
      throw new Error("OPFS should not be touched");
    },
    async entries() {
      opfsTouched += 1;
      throw new Error("OPFS should not be touched");
    },
  };
  const ok = await initShim({
    root: poisonRoot,
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  assert.equal(target.__d2ShimActive, true);
  assert.equal(opfsTouched, 0);
  const appDeps = calls.find(([name]) => name === "app")[2];
  assert.equal(appDeps.facts().data.app, "native-build");
});

test("initShim falls back to OPFS when native readActive returns null and marks active shim", async () => {
  const calls = [];
  const target = makeTarget({
    androidAssets: {
      async readActive() {
        return null;
      },
    },
  });
  const ok = await initShim({
    root: makeRoot(ACTIVE),
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  assert.equal(target.__d2ShimActive, true);
  const appDeps = calls.find(([name]) => name === "app")[2];
  assert.equal(appDeps.facts().data.app, "build-1");
});

test("initShim passes playPage true to installTouch and initSetup passes playPage false", async () => {
  const calls = [];
  const target = makeTarget({ coarse: true });
  const ok = await initShim({
    root: makeRoot(ACTIVE),
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  const touchCall = calls.find(([name]) => name === "touch");
  assert.equal(touchCall[1], target.document);
  assert.deepEqual(touchCall[2], { playPage: true });

  const setupCalls = [];
  const setupTarget = makeTarget({ coarse: true });
  await initSetup({
    target: setupTarget,
    backend: makeBackend(),
    installers: recordingInstallers(setupCalls),
  });
  const setupTouch = setupCalls.find(([name]) => name === "touch");
  assert.equal(setupTouch[1], setupTarget.document);
  assert.deepEqual(setupTouch[2], { playPage: false });
});

function makeAuthOkSocketClass() {
  class AuthOkWebSocket {
    static instances = [];
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.closed = false;
      AuthOkWebSocket.instances.push(this);
      queueMicrotask(() => {
        if (this.closed) return;
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(data) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      this.sent.push(bytes);
      decodeFrameBytes(bytes)
        .then((msg) => {
          if (!msg || msg.type !== "auth") return;
          const reply = new TextEncoder().encode(
            JSON.stringify({
              v: 1,
              type: "auth_ok",
              accountId: "acc",
              build: msg.build,
              lockId: msg.lockId,
              serverTime: 1,
            }),
          );
          queueMicrotask(() => this.onmessage?.({ data: reply }));
        })
        .catch(() => {});
    }
    close(code = 1000, reason = "") {
      this.closed = true;
      this.readyState = 3;
      this.onclose?.({ code, reason });
    }
  }
  return AuthOkWebSocket;
}

test("initShim advertises worker_ready on desktop but skips it on phones and Android", async () => {
  const results = {};
  for (const [name, options] of [
    ["desktop", {}],
    ["phone", { coarse: true }],
    ["android", { android: true }],
  ]) {
    const AuthOkWebSocket = makeAuthOkSocketClass();
    const calls = [];
    const target = makeTarget(options);
    const states = [];
    const manager = {
      setState(state) {
        states.push(state);
      },
      stop() {},
      pending() {
        return 0;
      },
    };
    const ok = await initShim({
      root: makeRoot(ACTIVE),
      target,
      backend: makeBackend(),
      installers: recordingInstallers(calls),
      WebSocket: AuthOkWebSocket,
      replay: manager,
    });
    assert.equal(ok, true);
    await flush(20);
    const types = [];
    for (const sock of AuthOkWebSocket.instances) {
      for (const raw of sock.sent) {
        try {
          types.push((await decodeFrameBytes(raw)).type);
        } catch {
          // Undecodable frames are not protocol messages.
        }
      }
    }
    target.d2app.replays({
      on: true,
      free: true,
      server: "s",
      build: "b",
      frameP95: 16,
    });
    results[name] = { types, state: states.at(-1) };
    manager.stop();
  }
  assert.ok(results.desktop.types.includes("auth"));
  assert.ok(results.desktop.types.includes("worker_ready"));
  assert.equal(results.desktop.state.on, true);
  assert.equal(results.phone.types.includes("worker_ready"), false);
  assert.equal(results.phone.state.on, false);
  assert.equal(results.android.types.includes("worker_ready"), false);
  assert.equal(results.android.state.on, false);
});

function makeAndroidAssets(overrides = {}) {
  const calls = [];
  const exportBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const assets = {
    calls,
    async beginSync(meta) {
      calls.push(["beginSync", meta]);
      return { sessionId: "s1" };
    },
    async writeSyncChunk(sessionId, bytes) {
      calls.push(["writeSyncChunk", sessionId, [...new Uint8Array(bytes)]]);
    },
    async finalizeSync(sessionId, onProgress) {
      calls.push(["finalizeSync", sessionId]);
      if (typeof onProgress === "function") onProgress({ bytes: 4, total: 6 });
      return { build: "native", manifestHash: "hash-native", gen: "g-n", at: 1 };
    },
    async cancelSync(sessionId) {
      calls.push(["cancelSync", sessionId]);
    },
    async beginExport() {
      calls.push(["beginExport"]);
      return { sessionId: "e1", totalBytes: exportBytes.length, manifest: { manifestHash: "export-hash" } };
    },
    async readExportChunk(sessionId, offset, length) {
      calls.push(["readExportChunk", sessionId, offset, length]);
      return exportBytes.slice(offset, offset + length).buffer;
    },
    async endExport(sessionId) {
      calls.push(["endExport", sessionId]);
    },
    ...overrides,
  };
  return assets;
}

test("android pack worker streams import messages through __d2sAndroidAssets", async () => {
  const assets = makeAndroidAssets();
  const syncActive = [];
  const worker = createAndroidPackWorker({
    assets,
    android: { setSyncActive: (active) => syncActive.push(active) },
  });
  const messages = [];
  worker.addEventListener("message", (event) => messages.push(event.data));

  worker.postMessage({ type: "import-begin", totalBytes: 6 });
  worker.postMessage({ type: "import-chunk", data: new Uint8Array([1, 2, 3]).buffer });
  worker.postMessage({ type: "import-chunk", data: new Uint8Array([4, 5, 6]) });
  worker.postMessage({ type: "import-end" });
  await waitFor(() => messages.some((msg) => msg.type === "pack-done"));

  assert.deepEqual(syncActive, [true, false]);
  assert.deepEqual(
    assets.calls.map(([name]) => name),
    ["beginSync", "writeSyncChunk", "writeSyncChunk", "finalizeSync"],
  );
  assert.equal(assets.calls[0][1].totalBytes, 6);
  assert.deepEqual(assets.calls[1], ["writeSyncChunk", "s1", [1, 2, 3]]);
  assert.deepEqual(assets.calls[2], ["writeSyncChunk", "s1", [4, 5, 6]]);
  assert.deepEqual(messages.find((msg) => msg.type === "progress"), {
    type: "progress",
    bytes: 4,
    total: 6,
  });
  assert.deepEqual(messages.find((msg) => msg.type === "pack-done"), {
    type: "pack-done",
    manifestHash: "hash-native",
  });
  worker.terminate();
});

test("android pack worker streams export chunks and reports export-done", async () => {
  const assets = makeAndroidAssets();
  const syncActive = [];
  const worker = createAndroidPackWorker({
    assets,
    android: { setSyncActive: (active) => syncActive.push(active) },
    chunkSize: 4,
  });
  const messages = [];
  worker.addEventListener("message", (event) => messages.push(event.data));

  worker.postMessage({ type: "export-start" });
  await waitFor(() => messages.some((msg) => msg.type === "export-done"));

  const chunks = messages
    .filter((msg) => msg.type === "chunk")
    .map((msg) => [...new Uint8Array(msg.data)]);
  assert.deepEqual(chunks, [
    [1, 2, 3, 4],
    [5, 6],
  ]);
  assert.deepEqual(
    assets.calls.map(([name]) => name),
    ["beginExport", "readExportChunk", "readExportChunk", "endExport"],
  );
  assert.deepEqual(assets.calls[1], ["readExportChunk", "e1", 0, 4]);
  assert.deepEqual(assets.calls[2], ["readExportChunk", "e1", 4, 2]);
  assert.deepEqual(messages.find((msg) => msg.type === "export-done"), {
    type: "export-done",
    manifestHash: "export-hash",
    totalBytes: 6,
  });
  assert.deepEqual(syncActive, [true, false]);
  worker.terminate();
});

test("android pack worker accepts import-start/finish aliases, cancel and terminate cleanup", async () => {
  const assets = makeAndroidAssets();
  const syncActive = [];
  const worker = createAndroidPackWorker({
    assets,
    android: { setSyncActive: (active) => syncActive.push(active) },
  });
  const messages = [];
  worker.addEventListener("message", (event) => messages.push(event.data));

  worker.postMessage({ type: "import-start", totalBytes: 5 });
  worker.postMessage({ type: "import-chunk", data: new Uint8Array([1, 2]).buffer });
  worker.postMessage({ type: "cancel" });
  await waitFor(() => messages.some((msg) => msg.type === "error"));
  assert.match(messages.find((msg) => msg.type === "error").message, /cancel/i);
  assert.deepEqual(assets.calls.filter(([name]) => name === "cancelSync"), [
    ["cancelSync", "s1"],
  ]);
  assert.deepEqual(syncActive, [true, false]);
  worker.terminate();

  // terminate() during an active import cancels the native session and ends sync.
  const calls2 = [];
  const sync2 = [];
  const activeAssets = {
    async beginSync() {
      calls2.push("beginSync");
      return { sessionId: "s2" };
    },
    async writeSyncChunk() {},
    async finalizeSync() {
      return { manifestHash: "x" };
    },
    async cancelSync(sessionId) {
      calls2.push(["cancelSync", sessionId]);
    },
  };
  const worker2 = createAndroidPackWorker({
    assets: activeAssets,
    android: { setSyncActive: (active) => sync2.push(active) },
  });
  worker2.postMessage({ type: "import-begin", totalBytes: 3 });
  await waitFor(() => calls2.includes("beginSync"));
  worker2.postMessage({ type: "import-chunk", data: new Uint8Array([1, 2, 3]).buffer });
  worker2.terminate();
  await flush();
  assert.deepEqual(calls2.filter((entry) => Array.isArray(entry)), [["cancelSync", "s2"]]);
  assert.deepEqual(sync2, [true, false]);
});
