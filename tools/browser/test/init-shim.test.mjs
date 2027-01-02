import test from "node:test";
import assert from "node:assert/strict";
import { shouldGate, initShim, initSetup } from "../shim/index.js";
import { installUpdateBridge } from "../shim/bridge-update.js";
import { installAppBridge } from "../shim/bridge-app.js";
import { installDesktopBridge } from "../shim/bridge-desktop.js";
import { createSetupDeps } from "../shim/extract/setup-deps.js";
import { installTouch } from "../shim/touch.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();
const ACTIVE = { build: "build-1", manifestHash: "hash-1", gen: "g-1", at: 123 };

function makeRoot(active) {
  const state = { files: new Map(), dirs: new Set([""]) };
  if (active !== undefined) {
    state.dirs.add("d2");
    const text = typeof active === "string" ? active : JSON.stringify(active);
    state.files.set("d2/active.json", enc.encode(text));
  }
  return fakeDirHandle(state);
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

function makeTarget({ search = "", coarse = false, build = "build-1", apiBase = "https://api.example" } = {}) {
  return {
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

const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

test("shouldGate and gated initShim install nothing", async () => {
  assert.equal(shouldGate(null), true);
  assert.equal(shouldGate({ manifestHash: "" }), true);
  assert.equal(shouldGate({ manifestHash: "h" }), false);

  for (const active of [undefined, "{not json", { ...ACTIVE, manifestHash: "" }]) {
    const calls = [];
    const backend = makeBackend({ saveCopy: "SAVE" });
    const target = makeTarget({ coarse: true });
    const ok = await initShim({
      root: makeRoot(active),
      target,
      backend,
      installers: recordingInstallers(calls),
    });
    assert.equal(ok, false, JSON.stringify(active));
    assert.deepEqual(calls, []);
    assert.deepEqual(backend.calls, []);
    assert.equal(target.d2app, undefined);
    assert.equal(target.d2update, undefined);
    assert.equal(target.d2desktop, undefined);
  }
});

test("active manifest loads the mirror and wires bridges, online and setup deps", async () => {
  const calls = [];
  const root = makeRoot(ACTIVE);
  const backend = makeBackend({
    saveCopy: "SAVE-1",
    saveCopies: JSON.stringify(["SAVE-1"]),
    session: "tok-123",
  });
  const target = makeTarget();
  const ok = await initShim({
    root,
    target,
    backend,
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  assert.deepEqual(backend.calls.slice(0, 1), ["loadAll"]);

  const names = calls.map(([name]) => name);
  assert.deepEqual(names, ["setupDeps", "update", "app", "desktop"]);
  assert.equal(target.d2app !== undefined, true);
  assert.equal(target.d2update !== undefined, true);
  assert.equal(target.d2desktop !== undefined, true);

  const setupConfig = calls.find(([name]) => name === "setupDeps")[1];
  assert.equal(setupConfig.root, root);
  assert.equal(setupConfig.build, "build-1");
  assert.equal(setupConfig.apiBase, "https://api.example");
  assert.equal(typeof setupConfig.online.token, "function");
  assert.equal(setupConfig.online.token(), "tok-123");

  const appDeps = calls.find(([name]) => name === "app")[2];
  assert.equal(typeof appDeps.replays, "function");
  assert.equal(typeof appDeps.report, "function");
  assert.equal(appDeps.facts().platform, "web");
  assert.deepEqual(Object.keys(appDeps.facts()).sort(), [
    "asar",
    "data",
    "gone",
    "gpu",
    "memory",
    "platform",
  ]);
  assert.equal(appDeps.online.token(), "tok-123");

  const desktopDeps = calls.find(([name]) => name === "desktop")[2];
  assert.equal((await desktopDeps.state()).platform, "web");
  assert.equal((await desktopDeps.state()).version, "build-1");

  // The mirror answers sync-shaped bridge calls from IndexedDB data.
  assert.equal(target.d2app.saveCopy(), "SAVE-1");
  assert.equal(target.d2app.saveCopies()[0], "SAVE-1");
  assert.equal(target.d2app.systemLocale(), "en-US");
  assert.equal(target.d2app.graves(), null);
  const previousFetch = globalThis.fetch;
  const posts = [];
  globalThis.fetch = async (url, init) => {
    posts.push({ url, init });
    return new Response('{"ok":true}', { status: 202, headers: { "Content-Type": "application/json" } });
  };
  try {
    assert.deepEqual(await target.d2app.report("{}"), { status: 202, error: null });
    assert.equal(posts.length, 1);
    assert.equal(posts[0].url, "/api/report");
  } finally {
    globalThis.fetch = previousFetch;
  }
  const updateState = await target.d2update.state();
  assert.equal(updateState.active, false);
  assert.equal(updateState.status.kind, "current");

  // Writes go through the mirror to the fake backend.
  target.d2app.persist(true, "SAVE-2");
  await flush();
  assert.equal(target.d2app.saveCopy(), "SAVE-2");
  assert.ok(backend.puts.some(([key, value]) => key === "save" && value === "SAVE-2"));

  // No coarse pointer and no ?touch=1: touch is not installed.
  assert.equal(names.includes("touch"), false);
});

test("active initShim registers /sw.js for scope /, waits for controller and sets d2s:files own", async () => {
  const calls = [];
  const registered = [];
  const storage = new Map();
  let triggerController = null;
  const sw = {
    controller: null,
    ready: Promise.resolve(),
    async register(path, opts) {
      registered.push([path, opts]);
      setTimeout(() => {
        sw.controller = { scriptURL: "/sw.js" };
        triggerController?.();
      }, 5);
      return { active: true };
    },
    addEventListener(type, fn) {
      if (type === "controllerchange") triggerController = fn;
    },
    removeEventListener() {},
  };
  const target = makeTarget();
  target.navigator.serviceWorker = sw;
  target.localStorage = {
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    },
  };
  const ok = await initShim({
    root: makeRoot(ACTIVE),
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  assert.deepEqual(registered, [["/sw.js", { scope: "/" }]]);
  assert.deepEqual(sw.controller, { scriptURL: "/sw.js" });
  assert.equal(storage.get("d2s:files"), "own");
});

test("a coarse-only phone keeps the stock hosted marker after its one-time drop", async () => {
  const calls = [];
  const storage = new Map([["d2s:files", "hosted"]]);
  const target = makeTarget({ coarse: true });
  target.localStorage = {
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    },
  };
  const ok = await initShim({
    root: makeRoot(ACTIVE),
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, true);
  assert.equal(storage.get("d2s:files"), "hosted");
});

test("gated initShim registers no service worker and does not set d2s:files", async () => {
  const calls = [];
  const registered = [];
  const storage = new Map();
  const target = makeTarget();
  target.navigator.serviceWorker = {
    controller: null,
    ready: Promise.resolve(),
    async register(path, opts) {
      registered.push([path, opts]);
      return {};
    },
    addEventListener() {},
    removeEventListener() {},
  };
  target.localStorage = {
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    },
  };
  const ok = await initShim({
    root: makeRoot(),
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
  });
  assert.equal(ok, false);
  assert.deepEqual(registered, []);
  assert.equal(storage.has("d2s:files"), false);
  assert.deepEqual(calls, []);
});

test("touch is installed only when shouldEnableTouch says so", async () => {
  const cases = [
    { target: makeTarget({ coarse: true }), options: {}, expected: true },
    { target: makeTarget({ coarse: false, search: "" }), options: {}, expected: false },
    { target: makeTarget({ coarse: false, search: "?touch=1" }), options: {}, expected: true },
    { target: makeTarget({ coarse: false, search: "?foo=1&touch=1" }), options: {}, expected: true },
    { target: makeTarget({ coarse: true }), options: { touch: false }, expected: false },
  ];
  for (const { target, options, expected } of cases) {
    const calls = [];
    const ok = await initShim({
      root: makeRoot(ACTIVE),
      target,
      backend: makeBackend(),
      installers: recordingInstallers(calls),
      ...options,
    });
    assert.equal(ok, true);
    const touchCalls = calls.filter(([name]) => name === "touch");
    assert.equal(touchCalls.length, expected ? 1 : 0);
    if (expected) assert.equal(touchCalls[0][1], target.document);
  }
});

test("the app bridge drives the replay manager with the real transport and bearer token", async () => {
  const calls = [];
  const target = makeTarget({ build: "build-1", apiBase: "https://api.example" });
  const backend = makeBackend({ session: "tok-123" });
  const fetchCalls = [];
  const jsonResponse = (value, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(value);
    },
    async arrayBuffer() {
      return enc.encode(JSON.stringify(value)).buffer;
    },
  });
  const bytesResponse = (bytes) => ({
    ok: true,
    status: 200,
    async arrayBuffer() {
      return bytes.slice().buffer;
    },
    async text() {
      return "";
    },
  });
  const fakeFetch = async (url, init = {}) => {
    fetchCalls.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (url === "https://api.example/v1/replays/lease") {
      return jsonResponse({ lease: "L1", job: { id: "job-1" }, due: 1e9 });
    }
    if (url === "https://api.example/v1/replays/kit/b1") {
      return bytesResponse(Uint8Array.from([1, 2, 3]));
    }
    if (url === "https://api.example/v1/replays/lease/L1") {
      return jsonResponse({ again: 5 });
    }
    if (url === "https://api.example/v1/replays/lease/L1/drop") {
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: "unexpected" }, 404);
  };

  let handlers = null;
  const posted = [];
  const spawnCalls = [];
  const timers = [];
  const logs = [];
  const ok = await initShim({
    root: makeRoot(ACTIVE),
    target,
    backend,
    installers: recordingInstallers(calls),
    replay: {
      fetch: fakeFetch,
      spawn(h) {
        spawnCalls.push(h);
        handlers = h;
        return {
          postMessage(message) {
            posted.push(message);
          },
          terminate() {},
        };
      },
      gate: { ok: () => true },
      now: () => 0,
      timers: {
        set(fn, ms) {
          timers.push({ fn, ms });
          return timers.length;
        },
        clear() {},
      },
      log: (line) => logs.push(line),
    },
  });
  assert.equal(ok, true);

  target.d2app.replays({
    on: true,
    free: true,
    server: "https://api.example",
    build: "b1",
    frameP95: 16,
  });
  await flush();

  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[0].url, "https://api.example/v1/replays/lease");
  assert.equal(fetchCalls[0].method, "POST");
  assert.equal(fetchCalls[0].headers.authorization, "Bearer tok-123");
  assert.equal(fetchCalls[0].headers["content-type"], "application/json");
  assert.equal(fetchCalls[0].headers["x-d2s-build"], "build-1");
  assert.equal(fetchCalls[1].url, "https://api.example/v1/replays/kit/b1");
  assert.equal(fetchCalls[1].method, "GET");

  assert.equal(spawnCalls.length, 1);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, "run");
  assert.deepEqual(posted[0].job, { id: "job-1" });
  assert.equal(posted[0].publicDir, "/");
  assert.equal(posted[0].d2Dir, "/d2");
  assert.equal(posted[0].due, 1e9);

  handlers.onMessage({ type: "verdict", verdict: { ok: true } });
  await flush();
  const verdictCall = fetchCalls.find((call) => call.url === "https://api.example/v1/replays/lease/L1");
  assert.ok(verdictCall, "verdict submitted to the lease endpoint");
  assert.equal(verdictCall.method, "POST");
  assert.equal(verdictCall.headers.authorization, "Bearer tok-123");
  assert.deepEqual(JSON.parse(verdictCall.body), { verdict: { ok: true } });
  assert.deepEqual(logs, []);
});

test("initShim wires the fork build into online requests", async () => {
  const calls = [];
  const target = makeTarget({ build: "20261222.1-fork.1" });
  const previousFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url, init });
    return { status: 200, ok: true, text: async () => "{}" };
  };
  try {
    const ok = await initShim({
      root: makeRoot(ACTIVE),
      target,
      backend: makeBackend(),
      installers: recordingInstallers(calls),
    });
    assert.equal(ok, true);
    const result = await target.d2app.online(
      "https://api.example",
      "20261222.1",
      "GET",
      "/v1/me",
    );
    assert.deepEqual(result, { status: 200, body: "{}" });
    const backendCalls = fetchCalls.filter((call) => call.url !== "/build.json");
    assert.equal(backendCalls.length, 1);
    assert.equal(backendCalls[0].url, "https://api.example/v1/me");
    assert.equal(backendCalls[0].init.headers["x-d2s-build"], "20261222.1-fork.1");
    // The bridge's initial /build.json check also ran at install.
    assert.ok(fetchCalls.some((call) => call.url === "/build.json"));
    assert.equal(typeof target.__d2sCheckBuildMatch, "function");
    assert.equal(typeof target.__d2sNotifyBuildMismatch, "function");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("initSetup installs d2desktop over the setup deps and session mirror", async () => {
  const calls = [];
  const target = makeTarget({ build: "build-7", apiBase: "https://api.example" });
  const backend = makeBackend({ session: "setup-tok" });
  const deps = await initSetup({
    target,
    backend,
    installers: recordingInstallers(calls),
  });
  assert.deepEqual(calls.map(([name]) => name), ["setupDeps", "desktop"]);
  assert.equal(backend.calls[0], "loadAll");
  const config = calls.find(([name]) => name === "setupDeps")[1];
  assert.equal(config.build, "build-7");
  assert.equal(config.apiBase, "https://api.example");
  assert.equal(config.online.token(), "setup-tok");
  assert.equal(target.d2desktop !== undefined, true);
  assert.equal((await target.d2desktop.state()).platform, "web");
  assert.equal((await target.d2desktop.state()).version, "build-7");
  assert.equal(await deps.prepare("missing"), false);
});

test("initSetup installs the touch layer on coarse pointers/?touch=1", async () => {
  function fakeTouchDocument() {
    const children = [];
    const classList = () => {
      const set = new Set();
      return {
        add(name) {
          set.add(name);
        },
        remove(name) {
          set.delete(name);
        },
        contains(name) {
          return set.has(name);
        },
      };
    };
    return {
      documentElement: { classList: classList() },
      body: { classList: classList() },
      head: {
        children,
        querySelector(sel) {
          if (!sel.startsWith("link")) return null;
          return children.find((el) => el.attrs?.href === "/shim/touch.css") ?? null;
        },
        appendChild(el) {
          children.push(el);
          return el;
        },
      },
      querySelector() {
        return null;
      },
      createElement(tag) {
        return {
          tagName: tag,
          attrs: {},
          getAttribute(key) {
            return this.attrs[key] ?? null;
          },
          setAttribute(key, value) {
            this.attrs[key] = value;
          },
        };
      },
      defaultView: { innerWidth: 844, innerHeight: 390, addEventListener() {} },
      addEventListener() {},
    };
  }

  for (const { coarse, search, expectTouch } of [
    { coarse: true, search: "", expectTouch: true },
    { coarse: false, search: "?touch=1", expectTouch: true },
    { coarse: false, search: "", expectTouch: false },
  ]) {
    const calls = [];
    const target = makeTarget({ coarse, search });
    target.document = fakeTouchDocument();
    await initSetup({ target, backend: makeBackend(), installers: recordingInstallers(calls) });
    assert.equal(
      target.document.documentElement.classList.contains("d2s-touch"),
      expectTouch,
      `touch ${coarse}/${search}`,
    );
    const links = target.document.head.children.filter(
      (el) => el.attrs?.href === "/shim/touch.css",
    );
    assert.equal(links.length, expectTouch ? 1 : 0, `stylesheet ${coarse}/${search}`);
  }
});

test("a prebuilt replay manager seam receives the state from the app bridge", async () => {
  const calls = [];
  const target = makeTarget();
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
    replay: manager,
  });
  assert.equal(ok, true);
  target.d2app.replays({
    on: true,
    free: false,
    server: "s",
    build: "b",
    frameP95: 12,
  });
  assert.deepEqual(states, [
    { on: true, free: false, server: "s", build: "b", frameP95: 12 },
  ]);
});

function makeFlakyRoot(active, failures) {
  const state = { files: new Map(), dirs: new Set([""]) };
  if (active !== undefined) {
    state.dirs.add("d2");
    const text = typeof active === "string" ? active : JSON.stringify(active);
    state.files.set("d2/active.json", enc.encode(text));
  }
  const base = fakeDirHandle(state);
  const pending = [...failures];
  return {
    async getDirectoryHandle(name, opts) {
      const dir = await base.getDirectoryHandle(name, opts);
      if (name !== "d2") return dir;
      return {
        async getDirectoryHandle(child, childOpts) {
          return dir.getDirectoryHandle(child, childOpts);
        },
        async getFileHandle(file, fileOpts) {
          const handle = await dir.getFileHandle(file, fileOpts);
          if (file !== "active.json" || fileOpts?.create) return handle;
          return {
            async getFile() {
              const failure = pending.shift();
              if (failure) {
                const err = new Error(failure);
                err.name = failure;
                throw err;
              }
              return handle.getFile();
            },
          };
        },
        async *entries() {
          yield* dir.entries();
        },
        async *keys() {
          yield* dir.keys();
        },
        removeEntry(name, opts) {
          return dir.removeEntry(name, opts);
        },
      };
    },
  };
}

function makeSessionStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test("initShim retries transient OPFS read errors and clears a stale last-gate", async () => {
  const calls = [];
  const target = makeTarget();
  target.sessionStorage = makeSessionStorage({ "d2s:last-gate": "missing" });
  const root = makeFlakyRoot(ACTIVE, ["NotReadableError", "NotReadableError"]);
  const ok = await initShim({
    root,
    target,
    backend: makeBackend(),
    installers: recordingInstallers(calls),
    opfsRetryDelaysMs: [0, 0, 0],
  });
  assert.equal(ok, true);
  assert.equal(target.sessionStorage.getItem("d2s:last-gate"), null);
});

test("gated initShim records the exact d2s:last-gate reason and warns", async () => {
  const cases = [
    { name: "missing", root: makeRoot(), expected: "missing" },
    { name: "invalid", root: makeRoot("{not json"), expected: "invalid" },
    {
      name: "read-error",
      root: makeFlakyRoot(ACTIVE, [
        "NotReadableError",
        "NotReadableError",
        "NotReadableError",
        "NotReadableError",
      ]),
      expected: "read-error:NotReadableError",
    },
    {
      name: "extractor mismatch",
      root: makeRoot({ ...ACTIVE, extractor: "old-tag" }),
      targetExtractor: "new-tag",
      expected: "extractor-mismatch:old-tag!=new-tag",
    },
  ];
  for (const entry of cases) {
    const calls = [];
    const target = makeTarget();
    if (entry.targetExtractor) target.__d2Extractor = entry.targetExtractor;
    target.sessionStorage = makeSessionStorage();
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.map(String).join(" "));
    try {
      const ok = await initShim({
        root: entry.root,
        target,
        backend: makeBackend(),
        installers: recordingInstallers(calls),
        opfsRetryDelaysMs: [0, 0, 0],
      });
      assert.equal(ok, false, entry.name);
    } finally {
      console.warn = originalWarn;
    }
    assert.equal(target.sessionStorage.getItem("d2s:last-gate"), entry.expected, entry.name);
    assert.ok(
      warnings.some((line) => line.includes(entry.expected)),
      `${entry.name}: console.warn includes the gate reason`,
    );
  }
});

test("initShim last-gate storage and warnings are best-effort when blocked", async () => {
  const calls = [];
  const blockedMethodTarget = makeTarget();
  blockedMethodTarget.sessionStorage = {
    getItem() {
      throw new Error("storage blocked");
    },
    setItem() {
      throw new Error("storage blocked");
    },
    removeItem() {
      throw new Error("storage blocked");
    },
  };
  const blockedGetterTarget = makeTarget();
  Object.defineProperty(blockedGetterTarget, "sessionStorage", {
    get() {
      throw new Error("storage blocked");
    },
  });
  const originalWarn = console.warn;
  console.warn = () => {
    throw new Error("console blocked");
  };
  try {
    const gated = await initShim({
      root: makeRoot(),
      target: blockedMethodTarget,
      backend: makeBackend(),
      installers: recordingInstallers(calls),
    });
    assert.equal(gated, false);

    const active = await initShim({
      root: makeRoot(ACTIVE),
      target: blockedGetterTarget,
      backend: makeBackend(),
      installers: recordingInstallers(calls),
    });
    assert.equal(active, true);
  } finally {
    console.warn = originalWarn;
  }
});
