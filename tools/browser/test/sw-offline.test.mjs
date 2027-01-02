import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const ORIGIN = "https://play.example";
const SW_SOURCE = fs.readFileSync(new URL("../shim/sw.js", import.meta.url), "utf8");
const enc = new TextEncoder();

class FakeResponse {
  constructor(body = "", init = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.redirected = init.redirected ?? false;
    this.headers = new Map(Object.entries(init.headers ?? {}));
  }
  async text() {
    if (typeof this.body === "string") return this.body;
    if (this.body && typeof this.body.text === "function") return this.body.text();
    return String(this.body);
  }
}

class FakeResponseWithHeaders extends FakeResponse {
  constructor(body = "", init = {}) {
    super(body, init);
    const entries =
      init.headers instanceof Map ? init.headers.entries() : Object.entries(init.headers ?? {});
    this.headers = new Map(
      [...entries].map(([name, value]) => [String(name).toLowerCase(), value]),
    );
  }
  get(name) {
    return this.headers.get(String(name).toLowerCase()) ?? null;
  }
}

function precacheType(url) {
  const path = String(url).split(/[?#]/, 1)[0];
  if (path === "/play" || path === "/play/" || path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".json")) return "application/json";
  if (path.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

function typedResponse(url, body, init = {}) {
  return new FakeResponseWithHeaders(body, {
    ...init,
    headers: { "content-type": precacheType(url), ...(init.headers ?? {}) },
  });
}

function createFakeCaches(initial = {}) {
  const store = new Map();
  const handles = new Map();
  const normalize = (key) => {
    const raw = typeof key === "string" ? key : key.url;
    const url = new URL(raw, ORIGIN);
    return url.pathname + url.search;
  };
  const handleFor = (name) => {
    if (!handles.has(name)) {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name);
      handles.set(name, {
        async put(key, response) {
          entries.set(normalize(key), response);
        },
        async match(key, options = {}) {
          const norm = normalize(key);
          if (entries.has(norm)) return entries.get(norm);
          if (options.ignoreSearch) {
            const path = norm.split("?")[0];
            for (const [stored, response] of entries) {
              if (stored.split("?")[0] === path) return response;
            }
          }
          return undefined;
        },
        async keys() {
          return [...entries.keys()];
        },
      });
    }
    return handles.get(name);
  };
  for (const [name, entries] of Object.entries(initial)) {
    const map = new Map();
    for (const [key, value] of Object.entries(entries)) map.set(normalize(key), value);
    store.set(name, map);
  }
  return {
    store,
    async open(name) {
      return handleFor(name);
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name) {
      handles.delete(name);
      return store.delete(name);
    },
    async match(key) {
      const norm = normalize(key);
      for (const entries of store.values()) {
        if (entries.has(norm)) return entries.get(norm);
      }
      return undefined;
    },
  };
}

function createFakeTimers() {
  const timers = [];
  let nextId = 1;
  return {
    timers,
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const timer = timers.find((entry) => entry.id === id);
      if (timer) timer.cleared = true;
    },
  };
}

function loadSw({
  manifest = null,
  fetchImpl = async (url) => typedResponse(url, `network:${url}`),
  caches = createFakeCaches(),
  timers = null,
  registrationActive = null,
  root = null,
  getDirectory = null,
  userAgent = undefined,
} = {}) {
  let source = SW_SOURCE;
  if (manifest !== null) {
    const marker = "const APP_SHELL_MANIFEST = null;";
    assert.ok(source.includes(marker), "sw.js keeps the APP_SHELL_MANIFEST marker");
    source = source.replace(marker, `const APP_SHELL_MANIFEST = ${JSON.stringify(manifest)};`);
  }
  const listeners = new Map();
  const calls = { skipWaiting: 0, claim: 0, fetches: [], navigated: [] };
  const self = {
    location: { origin: ORIGIN },
    registration: { active: registrationActive },
    clients: {
      async claim() {
        calls.claim += 1;
      },
      async matchAll() {
        return [
          {
            url: `${ORIGIN}/play/`,
            navigate(url) {
              calls.navigated.push(url);
              return Promise.resolve();
            },
          },
        ];
      },
    },
    async skipWaiting() {
      calls.skipWaiting += 1;
    },
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
  };
  const sandbox = {
    self,
    caches,
    fetch: (input, init) => {
      calls.fetches.push({ input, init });
      return fetchImpl(input, init);
    },
    Response: FakeResponseWithHeaders,
    URL,
    console,
    setTimeout: timers ? timers.setTimeout : setTimeout,
    clearTimeout: timers ? timers.clearTimeout : clearTimeout,
  };
  if (getDirectory) sandbox.navigator = { storage: { getDirectory } };
  else if (root) sandbox.navigator = { storage: { getDirectory: async () => root } };
  if (userAgent !== undefined) {
    sandbox.navigator = { ...(sandbox.navigator ?? {}), userAgent };
  }
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "sw.js" });

  async function dispatchLifecycle(type) {
    const waits = [];
    const event = {
      waitUntil(promise) {
        waits.push(Promise.resolve(promise));
      },
    };
    for (const listener of listeners.get(type) ?? []) listener(event);
    await Promise.all(waits);
  }

  function dispatchMessage(data) {
    for (const listener of listeners.get("message") ?? []) listener({ data });
  }

  function dispatchFetch(request) {
    let responded = null;
    const event = {
      request,
      respondWith(promise) {
        responded = Promise.resolve(promise);
      },
    };
    for (const listener of listeners.get("fetch") ?? []) listener(event);
    return responded;
  }

  return { caches, calls, dispatchLifecycle, dispatchMessage, dispatchFetch };
}

const getRequest = (path, headers = null) => ({
  url: new URL(path, ORIGIN).href,
  method: "GET",
  headers: headers
    ? { get: (name) => headers[String(name).toLowerCase()] ?? null }
    : undefined,
});
const responseBody = async (res) => res.text();
const sorted = (values) => [...values].sort();

test("install precaches the whole app shell and only skips waiting on first install", async () => {
  const manifest = {
    cacheName: "d2s-shell-b1-tag",
    build: "b1",
    lockId: null,
    urls: ["/play/", "/boot.js?v=b1-tag", "/shim/index.js?v=tag", "/assets/a.js"],
  };
  const caches = createFakeCaches();
  const sw = loadSw({ manifest, caches });
  await sw.dispatchLifecycle("install");

  assert.equal(sw.calls.skipWaiting, 1);
  const entries = caches.store.get(manifest.cacheName);
  assert.ok(entries, "manifest cache created");
  assert.deepEqual(sorted(entries.keys()), sorted(manifest.urls));
  for (const url of manifest.urls) {
    assert.equal(await responseBody(entries.get(url)), `network:${url}`);
  }
  const playFetch = sw.calls.fetches.find((call) => call.input === "/play/");
  assert.equal(playFetch.init.cache, "reload");
  const assetFetch = sw.calls.fetches.find((call) => call.input === "/assets/a.js");
  assert.equal(assetFetch.init.cache, "reload", "every shell fetch bypasses the HTTP cache");

  // An already controlled client keeps the new worker waiting.
  const updated = loadSw({
    manifest,
    caches: createFakeCaches(),
    registrationActive: { state: "activated" },
  });
  await updated.dispatchLifecycle("install");
  assert.equal(updated.calls.skipWaiting, 0);
  assert.deepEqual(
    sorted(updated.caches.store.get(manifest.cacheName).keys()),
    sorted(manifest.urls),
  );
});

test("a failed shell precache rejects install and leaves the previous cache untouched", async () => {
  const oldResponse = new FakeResponse("old shell");
  const caches = createFakeCaches({
    "d2s-shell-old-tag": { "/play/": oldResponse },
  });
  const manifest = {
    cacheName: "d2s-shell-b2-tag2",
    build: "b2",
    lockId: null,
    urls: ["/play/", "/shim/index.js?v=tag2", "/assets/a.js"],
  };
  let n = 0;
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: async (url) => {
      n += 1;
      if (url === "/shim/index.js?v=tag2") return typedResponse(url, "broken", { status: 500 });
      return typedResponse(url, `ok:${url}`);
    },
  });
  await assert.rejects(() => sw.dispatchLifecycle("install"), /precache failed/);
  assert.equal(n, 3, "only the initial concurrent batch is started before failure");
  assert.equal(sw.calls.skipWaiting, 0);
  assert.equal(caches.store.has(manifest.cacheName), false, "no partial cache left behind");
  assert.equal(caches.store.get("d2s-shell-old-tag").get("/play/"), oldResponse);
  assert.equal(await responseBody(oldResponse), "old shell");
});

test("a poisoned old shell cache makes the repair worker take over and reload windows", async () => {
  const caches = createFakeCaches({
    "d2s-shell-poisoned": {
      "/play/": typedResponse("/play/", "old shell"),
      "/assets/app.js": new FakeResponseWithHeaders("<!doctype html>", {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    },
  });
  const manifest = {
    cacheName: "d2s-shell-repair",
    build: "b-repair",
    lockId: null,
    urls: ["/play/", "/assets/app.js"],
  };
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: async (url) => typedResponse(url, `ok:${url}`),
    registrationActive: { state: "activated" },
  });
  await sw.dispatchLifecycle("install");
  assert.equal(sw.calls.skipWaiting, 1, "repair worker skips waiting despite an active worker");
  await sw.dispatchLifecycle("activate");
  assert.deepEqual(sorted(await sw.caches.keys()), ["d2s-shell-repair"]);
  assert.equal(sw.calls.claim, 1);
  assert.deepEqual(sw.calls.navigated, [`${ORIGIN}/play/`], "poisoned windows reload once the repair worker activates");
});

test("a clean old shell cache keeps the update waiting (no mid-session swap)", async () => {
  const caches = createFakeCaches({
    "d2s-shell-old": {
      "/play/": typedResponse("/play/", "old shell"),
      "/assets/app.js": typedResponse("/assets/app.js", "old script"),
    },
  });
  const manifest = {
    cacheName: "d2s-shell-normal",
    build: "b-normal",
    lockId: null,
    urls: ["/play/", "/assets/app.js"],
  };
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: async (url) => typedResponse(url, `ok:${url}`),
    registrationActive: { state: "activated" },
  });
  await sw.dispatchLifecycle("install");
  assert.equal(sw.calls.skipWaiting, 0);
  await sw.dispatchLifecycle("activate");
  assert.deepEqual(sw.calls.navigated, []);
});

test("a 200 HTML fallback for a script URL rejects install and is never cached", async () => {
  const oldResponse = new FakeResponse("old shell");
  const caches = createFakeCaches({
    "d2s-shell-old-tag": { "/play/": oldResponse },
  });
  const manifest = {
    cacheName: "d2s-shell-html-poison",
    build: "b-poison",
    lockId: null,
    urls: ["/play/", "/assets/app.js"],
  };
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: async (url) => {
      if (url === "/assets/app.js") {
        return new FakeResponseWithHeaders("<!doctype html><title>Home</title>", {
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      return typedResponse(url, `ok:${url}`);
    },
  });
  await assert.rejects(() => sw.dispatchLifecycle("install"), /precache failed/);
  assert.equal(caches.store.has(manifest.cacheName), false, "poisoned shell cache deleted");
  assert.equal(caches.store.get("d2s-shell-old-tag").get("/play/"), oldResponse);
  assert.equal(sw.calls.skipWaiting, 0);
});

test("install precaches with bounded concurrency (6), streams cache.put, and cleans up on mid-batch failure", async () => {
  const urls = Array.from({ length: 15 }, (_, i) => `/assets/chunk-${i}.js`);
  const manifest = {
    cacheName: "d2s-shell-stream-1",
    build: "b-stream",
    lockId: null,
    urls,
  };
  let inFlight = 0;
  let maxInFlight = 0;
  const pending = new Map();
  const putOrder = [];
  const baseCaches = createFakeCaches();
  const caches = {
    ...baseCaches,
    async open(name) {
      const handle = await baseCaches.open(name);
      return {
        ...handle,
        async put(key, response) {
          putOrder.push(key);
          return handle.put(key, response);
        },
      };
    },
  };
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: (url) =>
      new Promise((resolve) => {
        inFlight += 1;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
        pending.set(url, (res) => {
          inFlight -= 1;
          resolve(res);
        });
      }),
  });

  const installPromise = sw.dispatchLifecycle("install");
  for (let i = 0; i < 10 && pending.size < 6; i++) await Promise.resolve();
  assert.equal(pending.size, 6, "starts at most 6 concurrent fetches");
  assert.equal(maxInFlight, 6);

  // Resolve the first URL while others are still pending -> cache.put streams immediately.
  const firstUrl = urls[0];
  pending.get(firstUrl)(typedResponse(firstUrl, `ok:${firstUrl}`));
  pending.delete(firstUrl);
  for (let i = 0; i < 10 && putOrder.length === 0; i++) await Promise.resolve();
  assert.deepEqual(putOrder, [firstUrl], "streams cache.put before remaining fetches finish");

  // Drain all remaining fetches cleanly.
  while (pending.size > 0 || putOrder.length < urls.length) {
    for (const [url, resolve] of [...pending]) {
      pending.delete(url);
      resolve(typedResponse(url, `ok:${url}`));
    }
    await Promise.resolve();
  }
  await installPromise;
  assert.equal(maxInFlight, 6);
  assert.equal(baseCaches.store.get(manifest.cacheName).size, urls.length);

  // Mid-batch failure aborts remaining queued URLs and deletes the partial cache.
  const oldResponse = new FakeResponse("old shell");
  const failCaches = createFakeCaches({
    "d2s-shell-old": { "/play/": oldResponse },
  });
  const failManifest = {
    cacheName: "d2s-shell-stream-fail",
    build: "b-fail",
    lockId: null,
    urls,
  };
  let failInFlight = 0;
  let failMaxInFlight = 0;
  const startedUrls = [];
  const failPending = new Map();
  const failSw = loadSw({
    manifest: failManifest,
    caches: failCaches,
    fetchImpl: (url) =>
      new Promise((resolve) => {
        startedUrls.push(url);
        failInFlight += 1;
        if (failInFlight > failMaxInFlight) failMaxInFlight = failInFlight;
        failPending.set(url, (res) => {
          failInFlight -= 1;
          resolve(res);
        });
      }),
  });
  const failInstall = failSw.dispatchLifecycle("install");
  for (let i = 0; i < 10 && failPending.size < 6; i++) await Promise.resolve();
  assert.equal(failMaxInFlight, 6);

  // Resolve 2 OK, then fail the 3rd while others in the batch are still in flight.
  failPending.get(urls[0])(typedResponse(urls[0], "ok-0"));
  failPending.delete(urls[0]);
  failPending.get(urls[1])(typedResponse(urls[1], "ok-1"));
  failPending.delete(urls[1]);
  for (let i = 0; i < 10 && failPending.size < 6; i++) await Promise.resolve();
  failPending.get(urls[2])(typedResponse(urls[2], "err", { status: 500 }));
  failPending.delete(urls[2]);

  await assert.rejects(() => failInstall, /precache failed/);
  assert.ok(startedUrls.length < urls.length, "aborts remaining queued URLs on error");
  assert.equal(failCaches.store.has(failManifest.cacheName), false, "partial cache deleted");

  // Even when remaining in-flight fetches settle later, they must not recreate the cache.
  for (const [url, resolve] of [...failPending]) {
    failPending.delete(url);
    resolve(typedResponse(url, `late:${url}`));
  }
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(failCaches.store.has(failManifest.cacheName), false);
  assert.equal(failCaches.store.get("d2s-shell-old").get("/play/"), oldResponse);
  assert.equal(failSw.calls.skipWaiting, 0);
});

test("activate prunes stale d2s-shell caches and keeps unrelated caches", async () => {
  const initial = {
    "d2s-shell-old-1": { "/play/": new FakeResponse("old1") },
    "d2s-shell-old-2": { "/play/": new FakeResponse("old2") },
    "d2s-shell-current": { "/play/": new FakeResponse("current") },
    "unrelated-cache": { "/x": new FakeResponse("keep") },
  };
  const sw = loadSw({
    manifest: { cacheName: "d2s-shell-current", build: "b", lockId: null, urls: [] },
    caches: createFakeCaches(initial),
  });
  await sw.dispatchLifecycle("activate");
  assert.deepEqual(sorted(await sw.caches.keys()), ["d2s-shell-current", "unrelated-cache"]);
  assert.equal(sw.calls.claim, 1);

  // Without a manifest every stale d2s-shell cache is pruned, other caches stay.
  const dev = loadSw({
    manifest: null,
    caches: createFakeCaches({
      "d2s-shell-old": { "/play/": new FakeResponse("old") },
      keep: { "/x": new FakeResponse("keep") },
    }),
  });
  await dev.dispatchLifecycle("activate");
  assert.deepEqual(sorted(await dev.caches.keys()), ["keep"]);
  assert.equal(dev.calls.claim, 1);
});

test("message d2s:sw:skipWaiting releases the waiting worker", () => {
  const sw = loadSw({
    manifest: { cacheName: "d2s-shell-b-t", build: "b", lockId: null, urls: [] },
  });
  sw.dispatchMessage({ type: "unrelated" });
  assert.equal(sw.calls.skipWaiting, 0);
  sw.dispatchMessage({ type: "d2s:sw:skipWaiting" });
  assert.equal(sw.calls.skipWaiting, 1);
});

test("/play/ navigation is network-first and falls back to the cached shell", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/play/": new FakeResponse("cached shell") },
  });

  // Fast network wins.
  const online = loadSw({
    manifest,
    caches,
    fetchImpl: async () => new FakeResponse("fresh shell"),
  });
  const fresh = await online.dispatchFetch(getRequest("/play/"));
  assert.equal(await responseBody(fresh), "fresh shell");
  assert.equal(online.calls.fetches.length, 1);
  assert.equal(online.calls.fetches[0].init.cache, "no-store");

  // Network rejection falls back to the cached shell.
  const offline = loadSw({
    manifest,
    caches,
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  const cached = await offline.dispatchFetch(getRequest("/play/"));
  assert.equal(await responseBody(cached), "cached shell");

  // /play canonicalizes to the cached /play/ shell.
  const canonical = await offline.dispatchFetch(getRequest("/play"));
  assert.equal(await responseBody(canonical), "cached shell");

  // /play/index.html canonicalizes to the same cached /play/ shell.
  const viaIndex = await offline.dispatchFetch(getRequest("/play/index.html"));
  assert.equal(await responseBody(viaIndex), "cached shell");
  const freshIndex = await online.dispatchFetch(getRequest("/play/index.html"));
  assert.equal(await responseBody(freshIndex), "fresh shell");
  assert.equal(online.calls.fetches.at(-1).init.cache, "no-store");
});

test("uncached navigation routes pass straight through without the 2.5s shell race", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/", "/assets/app.js"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/play/": new FakeResponse("cached shell") },
  });
  for (const path of ["/setup.html", "/setup", "/setup/", "/shim/sync.html", "/shim/sync"]) {
    const timers = createFakeTimers();
    const sw = loadSw({
      manifest,
      caches,
      timers,
      fetchImpl: async () => new FakeResponse(`network ${path}`),
    });
    const res = await sw.dispatchFetch(getRequest(path));
    assert.equal(timers.timers.length, 0, `${path} does not start the shell timeout`);
    assert.equal(await responseBody(res), `network ${path}`);
  }

  // Offline uncached routes surface the real network error instead of a synthetic
  // 2.5 s timeout, and still never fall back to an unrelated cached page.
  const offline = loadSw({
    manifest,
    caches,
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  for (const path of ["/setup.html", "/shim/sync.html", "/shim/sync"]) {
    await assert.rejects(offline.dispatchFetch(getRequest(path)), /offline/);
  }
});

test("setup and sync navigation survive Pages clean-URL redirects", async () => {
  // Cloudflare Pages redirects /setup.html -> /setup and /shim/sync.html -> /shim/sync.
  // A navigation request cannot be answered with a redirected Response (Chrome
  // fails the navigation), whether it came from the network or the shell cache.
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/setup.html", "/shim/sync.html"],
  };
  for (const path of ["/setup.html", "/shim/sync.html"]) {
    const caches = createFakeCaches({
      [manifest.cacheName]: {
        [path]: new FakeResponse(`cached ${path}`, { redirected: true }),
      },
    });
    const online = loadSw({
      manifest,
      caches,
      fetchImpl: async () => new FakeResponse(`network ${path}`, { redirected: true }),
    });
    const fresh = await online.dispatchFetch(getRequest(path));
    assert.equal(await responseBody(fresh), `network ${path}`);
    assert.equal(fresh.redirected, false, `${path} network answer is not marked redirected`);

    const offline = loadSw({
      manifest,
      caches,
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });
    const cached = await offline.dispatchFetch(getRequest(path));
    assert.equal(await responseBody(cached), `cached ${path}`);
    assert.equal(cached.redirected, false, `${path} cached answer is not marked redirected`);
  }
});

test("cached /setup.html answers offline /setup and /setup/ navigations", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/setup.html"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/setup.html": new FakeResponse("cached setup") },
  });
  const offline = loadSw({
    manifest,
    caches,
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  for (const path of ["/setup", "/setup/", "/setup.html"]) {
    const res = await offline.dispatchFetch(getRequest(path));
    assert.equal(await responseBody(res), "cached setup", path);
  }
});

test("/setup navigations bypass the HTTP cache with cache: no-store, cached or uncached", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/setup.html"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/setup.html": new FakeResponse("cached setup") },
  });
  const online = loadSw({
    manifest,
    caches,
    fetchImpl: async (request) =>
      new FakeResponse(`network ${new URL(typeof request === "string" ? request : request.url, ORIGIN).pathname}`),
  });
  for (const path of ["/setup", "/setup/", "/setup.html"]) {
    const res = await online.dispatchFetch(getRequest(path));
    assert.equal(await responseBody(res), `network ${path}`);
    assert.equal(
      online.calls.fetches.at(-1).init?.cache,
      "no-store",
      `${path} cached-route network fetch uses no-store`,
    );
  }

  for (const path of ["/setup", "/setup/", "/setup.html"]) {
    const uncached = loadSw({
      manifest,
      caches: createFakeCaches(),
      fetchImpl: async () => new FakeResponse(`network ${path}`),
    });
    const res = await uncached.dispatchFetch(getRequest(path));
    assert.equal(await responseBody(res), `network ${path}`);
    assert.equal(
      uncached.calls.fetches.at(-1).init?.cache,
      "no-store",
      `${path} uncached network fetch uses no-store`,
    );
  }
});

test("/play/ falls back to the cached shell when the network hangs past 2.5s", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/play/": new FakeResponse("cached shell") },
  });
  const timers = createFakeTimers();
  const sw = loadSw({
    manifest,
    caches,
    timers,
    fetchImpl: () => new Promise(() => {}),
  });
  const responded = sw.dispatchFetch(getRequest("/play/"));
  for (let i = 0; i < 10 && timers.timers.length === 0; i++) await Promise.resolve();
  assert.equal(timers.timers.length, 1);
  assert.equal(timers.timers[0].ms, 2500);
  timers.timers[0].fn();
  const res = await responded;
  assert.equal(await responseBody(res), "cached shell");
});

test("/assets and tagged /shim modules are cache-first", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: [
      "/assets/app-abc.js",
      "/shim/index.js?v=tag",
      "/boot.js?v=b-tag",
      "/import/worker.js?b=b",
    ],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: {
      "/assets/app-abc.js": new FakeResponse("asset cached"),
      "/shim/index.js?v=tag": new FakeResponse("shim cached"),
      "/shim/asset-pack.worker.js?v=tag": new FakeResponse("worker cached"),
      "/boot.js?v=b-tag": new FakeResponse("boot cached"),
      "/import/worker.js?b=b": new FakeResponse("import worker cached"),
    },
  });
  const sw = loadSw({
    manifest,
    caches,
    fetchImpl: async () => new FakeResponse("network"),
  });
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/assets/app-abc.js"))), "asset cached");
  assert.equal(
    await responseBody(await sw.dispatchFetch(getRequest("/shim/index.js?v=tag"))),
    "shim cached",
  );
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/boot.js?v=b-tag"))), "boot cached");
  assert.equal(
    await responseBody(await sw.dispatchFetch(getRequest("/import/worker.js?b=b"))),
    "import worker cached",
  );
  // Runtime shim URLs with a stale or missing query match the cached tagged copy by pathname.
  assert.equal(
    await responseBody(await sw.dispatchFetch(getRequest("/shim/index.js?v=4"))),
    "shim cached",
  );
  assert.equal(
    await responseBody(await sw.dispatchFetch(getRequest("/shim/asset-pack.worker.js"))),
    "worker cached",
  );
  assert.equal(sw.calls.fetches.length, 0, "cache hits never touch the network");

  // A cache miss falls back to the network with the full query key.
  const missing = await sw.dispatchFetch(getRequest("/shim/extra.js?v=tag"));
  assert.equal(await responseBody(missing), "network");
  assert.equal(sw.calls.fetches.length, 1);
  assert.equal(
    await (await sw.caches.open(manifest.cacheName)).match("/shim/extra.js?v=tag"),
    undefined,
    "cache misses are not silently stored",
  );
});

test("uncached setup scripts and shim workers pass to the network and surface offline errors", async () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/"],
  };
  const caches = createFakeCaches({
    [manifest.cacheName]: { "/play/": new FakeResponse("cached shell") },
  });
  const offline = loadSw({
    manifest,
    caches,
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  for (const path of [
    "/shim/sync.js?v=4",
    "/shim/extract/extractor.worker.js?v=3",
    "/shim/vendor/qrcode.js",
    "/import/worker.js?b=old",
  ]) {
    await assert.rejects(offline.dispatchFetch(getRequest(path)), /offline/, path);
  }
  assert.equal(
    offline.dispatchFetch(getRequest("/setup/setup.js")),
    null,
    "uncached /setup/* scripts keep the browser default",
  );
});

test("never-cached paths pass through untouched, and no manifest keeps dev behavior", () => {
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/", "/assets/app.js"],
  };
  const caches = createFakeCaches();
  const sw = loadSw({ manifest, caches });
  for (const path of [
    "/build.json",
    "/sw.js",
    "/changelog.json",
    "/site.json",
    "/v1/me",
    "/auth/google/start",
    "/ws-signal",
  ]) {
    assert.equal(sw.dispatchFetch(getRequest(path)), null, `${path} is not intercepted`);
    assert.equal(sw.dispatchFetch(getRequest(path)), null, `${path} is not intercepted twice`);
  }
  assert.equal(sw.calls.fetches.length, 0);
  assert.equal(caches.store.size, 0);

  const dev = loadSw({ manifest: null });
  assert.equal(dev.dispatchFetch(getRequest("/play/")), null);
  assert.equal(dev.dispatchFetch(getRequest("/assets/app.js")), null);
  assert.equal(dev.calls.fetches.length, 0);
});

test("/d2/* serves strictly from OPFS and never falls back to the network", async () => {
  const state = { files: new Map(), dirs: new Set(["", "d2", "d2/g-1"]) };
  state.files.set(
    "d2/active.json",
    enc.encode(JSON.stringify({ build: "b", manifestHash: "h", gen: "g-1", at: 1 })),
  );
  state.files.set("d2/g-1/items.json", enc.encode('{"items":1}'));
  const root = fakeDirHandle(state);
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/"],
  };
  const sw = loadSw({
    manifest,
    root,
    fetchImpl: async () => new FakeResponse("should not be fetched"),
  });
  const hit = await sw.dispatchFetch(getRequest("/d2/items.json"));
  assert.equal(hit.status, 200);
  assert.equal(await responseBody(hit), '{"items":1}');
  const miss = await sw.dispatchFetch(getRequest("/d2/missing.json"));
  assert.equal(miss.status, 404);
  assert.equal(sw.calls.fetches.length, 0, "d2 requests never touch the network");

  const dev = loadSw({ manifest: null, root });
  const devHit = await dev.dispatchFetch(getRequest("/d2/items.json"));
  assert.equal(devHit.status, 200);
  assert.equal(await responseBody(devHit), '{"items":1}');
});

function flakyReadRoot(state, failures) {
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
      };
    },
  };
}

test("/d2/* recovers when d2/active.json reads fail transiently", async () => {
  const state = { files: new Map(), dirs: new Set(["", "d2", "d2/g-1"]) };
  state.files.set(
    "d2/active.json",
    enc.encode(JSON.stringify({ build: "b", manifestHash: "h", gen: "g-1", at: 1 })),
  );
  state.files.set("d2/g-1/items.json", enc.encode('{"ok":1}'));
  const root = flakyReadRoot(state, ["NotReadableError", "NotReadableError"]);
  const sw = loadSw({ manifest: null, root });
  const res = await sw.dispatchFetch(getRequest("/d2/items.json"));
  assert.equal(res.status, 200);
  assert.equal(await responseBody(res), '{"ok":1}');
});

test("/d2/* passes through to native interception in the Android shell", () => {
  const state = { files: new Map(), dirs: new Set(["", "d2", "d2/g-1"]) };
  state.files.set(
    "d2/active.json",
    enc.encode(JSON.stringify({ build: "b", manifestHash: "h", gen: "g-1", at: 1 })),
  );
  state.files.set("d2/g-1/classes.json", enc.encode("{}"));
  const root = fakeDirHandle(state);
  const manifest = {
    cacheName: "d2s-shell-b-tag",
    build: "b",
    lockId: null,
    urls: ["/play/"],
  };
  const android = loadSw({
    manifest,
    root,
    // The WebView service worker sees WebView's UA without the app's suffix.
    userAgent:
      "Mozilla/5.0 (Linux; Android 13; M2012K11AC; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159.0.8154.107 Mobile Safari/537.36",
  });
  assert.equal(
    android.dispatchFetch(getRequest("/d2/classes.json")),
    null,
    "Android native store owns /d2/* even when OPFS has data",
  );
  assert.equal(android.calls.fetches.length, 0);

  const tagged = loadSw({
    manifest,
    root,
    userAgent: "Mozilla/5.0 (Linux; Android 13) D2SurvivorsAndroid/1.0.1",
  });
  assert.equal(tagged.dispatchFetch(getRequest("/d2/classes.json")), null);

  const browser = loadSw({
    manifest,
    root,
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/159.0.0.0",
  });
  assert.notEqual(
    browser.dispatchFetch(getRequest("/d2/classes.json")),
    null,
    "non-Android browsers still intercept /d2/*",
  );
});

test("/d2/* serves HTTP Range requests with 206, 416 and Accept-Ranges", async () => {
  const state = { files: new Map(), dirs: new Set(["", "d2", "d2/g-1"]) };
  state.files.set(
    "d2/active.json",
    enc.encode(JSON.stringify({ build: "b", manifestHash: "h", gen: "g-1", at: 1 })),
  );
  state.files.set("d2/g-1/items.bin", enc.encode("0123456789"));
  const sw = loadSw({ manifest: null, root: fakeDirHandle(state) });

  const full = await sw.dispatchFetch(getRequest("/d2/items.bin"));
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("accept-ranges"), "bytes");
  assert.equal(full.headers.get("content-length"), "10");
  assert.equal(await responseBody(full), "0123456789");

  const partial = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "bytes=2-5" }),
  );
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("accept-ranges"), "bytes");
  assert.equal(partial.headers.get("content-range"), "bytes 2-5/10");
  assert.equal(partial.headers.get("content-length"), "4");
  assert.equal(await responseBody(partial), "2345");

  const openEnded = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "bytes=7-" }),
  );
  assert.equal(openEnded.status, 206);
  assert.equal(openEnded.headers.get("content-range"), "bytes 7-9/10");
  assert.equal(await responseBody(openEnded), "789");

  const suffix = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "bytes=-3" }),
  );
  assert.equal(suffix.status, 206);
  assert.equal(suffix.headers.get("content-range"), "bytes 7-9/10");
  assert.equal(await responseBody(suffix), "789");

  const clamped = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "bytes=8-999" }),
  );
  assert.equal(clamped.status, 206);
  assert.equal(clamped.headers.get("content-range"), "bytes 8-9/10");
  assert.equal(await responseBody(clamped), "89");

  const unsatisfiable = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "bytes=10-12" }),
  );
  assert.equal(unsatisfiable.status, 416);
  assert.equal(unsatisfiable.headers.get("accept-ranges"), "bytes");
  assert.equal(unsatisfiable.headers.get("content-range"), "bytes */10");

  const invalidUnit = await sw.dispatchFetch(
    getRequest("/d2/items.bin", { range: "items=0-1" }),
  );
  assert.equal(invalidUnit.status, 200);
  assert.equal(await responseBody(invalidUnit), "0123456789");
  assert.equal(sw.calls.fetches.length, 0, "range requests never touch the network");
});

test("/d2/* caches the active generation and invalidates on activate, message or miss", async () => {
  const state = { files: new Map(), dirs: new Set(["", "d2"]) };
  const setActive = (gen, files = {}) => {
    for (const key of [...state.files.keys()]) {
      if (key.startsWith("d2/g-")) state.files.delete(key);
    }
    state.dirs.add(`d2/${gen}`);
    state.files.set(
      "d2/active.json",
      enc.encode(JSON.stringify({ build: "b", manifestHash: "h", gen, at: 1 })),
    );
    for (const [rel, content] of Object.entries(files)) {
      state.files.set(`d2/${gen}/${rel}`, enc.encode(content));
    }
  };
  setActive("g-1", { "items.json": "gen1" });
  let directoryCalls = 0;
  const sw = loadSw({
    manifest: null,
    getDirectory: async () => {
      directoryCalls += 1;
      return fakeDirHandle(state);
    },
  });

  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen1");
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen1");
  assert.equal(directoryCalls, 1, "active generation cached across requests");

  setActive("g-2", { "items.json": "gen2" });
  sw.dispatchMessage("d2s-opfs-changed");
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen2");
  assert.equal(directoryCalls, 2, "d2s-opfs-changed message invalidates the cache");

  setActive("g-3", { "items.json": "gen3" });
  await sw.dispatchLifecycle("activate");
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen3");
  assert.equal(directoryCalls, 3, "activate invalidates the cache");

  setActive("g-4", { "items.json": "gen4" });
  sw.dispatchMessage({ type: "d2s-opfs-changed" });
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen4");
  assert.equal(directoryCalls, 4);

  // A miss clears the cached generation and retries against the fresh active pointer.
  setActive("g-5", { "items.json": "gen5", "fresh.json": "new" });
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/fresh.json"))), "new");
  assert.equal(directoryCalls, 5, "a cache miss invalidates and re-reads the active generation");
  assert.equal(await responseBody(await sw.dispatchFetch(getRequest("/d2/items.json"))), "gen5");

  const missing = await sw.dispatchFetch(getRequest("/d2/nope.json"));
  assert.equal(missing.status, 404);
  assert.equal(sw.calls.fetches.length, 0, "d2 requests never touch the network");
});
