import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
// keep bridge-update tests aligned with fire-and-forget SW update triggering
import { installUpdateBridge } from "../shim/bridge-update.js";

function fakeStorage(initial = {}) {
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

function makeTarget(overrides = {}) {
  return {
    __d2Build: "build-old",
    __d2LockId: "lock-old",
    location: { reloads: 0, reload() { this.reloads += 1; } },
    localStorage: fakeStorage(),
    ...overrides,
  };
}

function jsonResponse(value, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return value;
    },
  };
}

test("/build.json mismatch emits reload and asks the service worker to update", async () => {
  const fetchCalls = [];
  const swUpdates = [];
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      return jsonResponse({ build: "build-new", lockId: "lock-new" });
    },
    serviceWorker: {
      async getRegistration() {
        return {
          async update() {
            swUpdates.push(Date.now());
          },
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));

  const result = await bridge.checkWebUpdate({ force: true });
  assert.deepEqual(result, {
    ok: true,
    mismatch: true,
    served: { build: "build-new", lockId: "lock-new" },
  });
  assert.deepEqual(fetchCalls, [{ url: "/build.json", init: { cache: "no-store" } }]);
  await delay(0);
  assert.equal(swUpdates.length, 1);
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].kind, "reload");
  assert.equal(statuses[0].build, "build-new");
  assert.equal(typeof statuses[0].at, "number");

  const state = await target.d2update.state();
  assert.equal(state.active, false);
  assert.equal(state.check, true);
  assert.equal(state.ready, null);
  assert.deepEqual(state.status, statuses[0]);
  bridge.dispose();
});

test("a stalled registration.update does not delay the reload prompt or gate result", async () => {
  const target = makeTarget();
  let resolveUpdate;
  const updatePromise = new Promise((resolve) => {
    resolveUpdate = resolve;
  });
  let updateStarted = false;
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: "build-new", lockId: "lock-new" }),
    serviceWorker: {
      async getRegistration() {
        return {
          update() {
            updateStarted = true;
            return updatePromise;
          },
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  const checked = bridge.checkWebUpdate({ force: true });
  const outcome = await Promise.race([
    checked.then((result) => (result.mismatch ? "returned" : "no-mismatch")),
    delay(50).then(() => "timeout"),
  ]);
  assert.equal(outcome, "returned");
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].kind, "reload");
  await delay(0);
  assert.equal(updateStarted, true, "the SW update still runs in the background");
  resolveUpdate();
  bridge.dispose();
});

test("/build.json lockId mismatch also emits reload", async () => {
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-new" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  const result = await bridge.checkWebUpdate({ force: true });
  assert.equal(result.ok, true);
  assert.equal(result.mismatch, true);
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].kind, "reload");
  assert.equal(statuses[0].build, "build-old");
  bridge.dispose();
});

test("webRev-only mismatch emits reload and updates the SW without blocking runs", async () => {
  const posted = [];
  const swUpdates = [];
  const target = makeTarget({
    __d2Build: "build-old",
    __d2LockId: "lock-old",
    __d2WebRev: "rev-old",
  });
  const bridge = installUpdateBridge(target, {
    fetch: async () =>
      jsonResponse({ build: "build-old", lockId: "lock-old", webRev: "rev-new" }),
    serviceWorker: {
      async getRegistration() {
        return {
          waiting: {
            postMessage(message) {
              posted.push(message);
            },
          },
          async update() {
            swUpdates.push(Date.now());
          },
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  try {
    const result = await bridge.checkWebUpdate({ force: true });
    assert.deepEqual(result, {
      ok: true,
      mismatch: false,
      webMismatch: true,
      served: { build: "build-old", lockId: "lock-old", webRev: "rev-new" },
    });
    await delay(0);
    assert.equal(swUpdates.length, 1);
    assert.deepEqual(posted, [], "a web-only deploy must not activate the waiting SW");
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].kind, "reload");
    assert.equal(statuses[0].build, "build-old");
    assert.equal(target.location.reloads, 0);
  } finally {
    bridge.dispose();
  }
});

test("matching build, lockId and webRev activates the waiting SW without reload", async () => {
  const posted = [];
  const target = makeTarget({
    __d2Build: "build-old",
    __d2LockId: "lock-old",
    __d2WebRev: "rev-same",
  });
  const bridge = installUpdateBridge(target, {
    fetch: async () =>
      jsonResponse({ build: "build-old", lockId: "lock-old", webRev: "rev-same" }),
    serviceWorker: {
      async getRegistration() {
        return {
          waiting: {
            postMessage(message) {
              posted.push(message);
            },
          },
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  try {
    const result = await bridge.checkWebUpdate({ force: true });
    assert.deepEqual(result, {
      ok: true,
      mismatch: false,
      served: { build: "build-old", lockId: "lock-old", webRev: "rev-same" },
    });
    assert.equal("webMismatch" in result, false);
    await delay(0);
    assert.deepEqual(posted, [{ type: "d2s:sw:skipWaiting" }]);
    assert.equal(statuses.length, 0);
  } finally {
    bridge.dispose();
  }
});

test("missing webRev on either side with matching build and lockId is treated as matching", async () => {
  for (const scenario of [
    { targetWebRev: undefined, servedWebRev: "rev-served" },
    { targetWebRev: "rev-client", servedWebRev: undefined },
  ]) {
    const target = makeTarget({
      __d2Build: "build-old",
      __d2LockId: "lock-old",
      __d2WebRev: scenario.targetWebRev,
    });
    const posted = [];
    const bridge = installUpdateBridge(target, {
      fetch: async () =>
        jsonResponse({
          build: "build-old",
          lockId: "lock-old",
          ...(scenario.servedWebRev ? { webRev: scenario.servedWebRev } : {}),
        }),
      serviceWorker: {
        async getRegistration() {
          return {
            waiting: {
              postMessage(message) {
                posted.push(message);
              },
            },
          };
        },
      },
      pollMs: 1e9,
      checkOnStart: false,
    });
    const statuses = [];
    target.d2update.onStatus((status) => statuses.push(status));
    try {
      const result = await bridge.checkWebUpdate({ force: true });
      assert.equal(result.ok, true);
      assert.equal(result.mismatch, false);
      assert.equal("webMismatch" in result, false);
      await delay(0);
      assert.deepEqual(posted, [{ type: "d2s:sw:skipWaiting" }]);
      assert.equal(statuses.length, 0);
    } finally {
      bridge.dispose();
    }
  }
});

test("offline /build.json checks fail silently and throttle non-forced repeats", async () => {
  let calls = 0;
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    fetch: async () => {
      calls += 1;
      throw new Error("offline");
    },
    minGapMs: 60_000,
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));

  assert.deepEqual(await bridge.checkWebUpdate(), { ok: false, offline: true });
  assert.equal(calls, 1);
  assert.equal(statuses.length, 0, "offline never emits an error status");
  const state = await target.d2update.state();
  assert.equal(state.status.kind, "current");

  assert.deepEqual(await bridge.checkWebUpdate(), { ok: false, throttled: true });
  assert.equal(calls, 1);
  assert.deepEqual(await bridge.checkWebUpdate({ force: true }), { ok: false, offline: true });
  assert.equal(calls, 2);
  assert.equal(statuses.length, 0);
  bridge.dispose();
});

test("non-ok or malformed /build.json responses are silent offline results", async () => {
  const target = makeTarget();
  const statuses = [];
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ error: "missing" }, 404),
    pollMs: 1e9,
    checkOnStart: false,
  });
  target.d2update.onStatus((status) => statuses.push(status));
  assert.deepEqual(await bridge.checkWebUpdate({ force: true }), { ok: false, offline: true });
  assert.equal(statuses.length, 0);
  bridge.dispose();
});

test("dev builds skip web checks unless explicitly allowed", async () => {
  let calls = 0;
  const target = makeTarget({ __d2Build: "dev", __d2LockId: null });
  const bridge = installUpdateBridge(target, {
    fetch: async () => {
      calls += 1;
      return jsonResponse({ build: "build-new", lockId: null });
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const skipped = await bridge.checkWebUpdate({ force: true });
  assert.equal(skipped.ok, false);
  assert.equal(calls, 0);
  bridge.dispose();

  const allowedTarget = makeTarget({ __d2Build: "dev", __d2LockId: null });
  const allowed = installUpdateBridge(allowedTarget, {
    allowDevCheck: true,
    fetch: async () => {
      calls += 1;
      return jsonResponse({ build: "build-new", lockId: null });
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const checked = await allowed.checkWebUpdate({ force: true });
  assert.equal(checked.ok, true);
  assert.equal(checked.mismatch, true);
  assert.equal(calls, 1);
  allowed.dispose();
});

test("restart sends skipWaiting to a waiting SW, waits for controllerchange, then reloads", async () => {
  const target = makeTarget();
  const posted = [];
  let controllerListener = null;
  let removedListener = null;
  const serviceWorker = {
    async getRegistration() {
      return {
        waiting: {
          postMessage(message) {
            posted.push(message);
            setTimeout(() => controllerListener?.(), 0);
          },
        },
      };
    },
    addEventListener(type, fn) {
      if (type === "controllerchange") controllerListener = fn;
    },
    removeEventListener(type, fn) {
      if (type === "controllerchange" && fn === controllerListener) removedListener = fn;
    },
  };
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    serviceWorker,
    pollMs: 1e9,
    checkOnStart: false,
  });
  await target.d2update.restart();
  assert.deepEqual(posted, [{ type: "d2s:sw:skipWaiting" }]);
  assert.equal(target.location.reloads, 1);
  assert.ok(removedListener, "controllerchange listener cleaned up");
  bridge.dispose();
});

test("restart applies a ready shell update and emits installing before reload", async () => {
  const order = [];
  let shellStatus = null;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {
      order.push("apply");
    },
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => {
    statuses.push(status);
    if (status.kind === "installing") order.push("installing");
  });
  shellStatus({ kind: "ready", build: "v2", at: 1 });
  const state = await target.d2update.state();
  assert.equal(state.active, true);
  assert.equal(state.ready, "v2");
  assert.equal(statuses.at(-1).kind, "ready");

  // The matching web build does not trigger a reload over the shell update.
  const mismatch = await bridge.checkWebUpdate({ force: true });
  assert.equal(mismatch.ok, true);
  assert.equal(mismatch.mismatch, false);

  await target.d2update.restart();
  assert.equal(order[0], "installing");
  assert.equal(order[1], "apply");
  assert.equal(statuses.at(-1).kind, "installing");
  assert.equal(target.location.reloads, 0);
  bridge.dispose();

  // target.__d2sShellUpdate is detected without the explicit option.
  const viaTarget = makeTarget({ __d2sShellUpdate: shell });
  const bridge2 = installUpdateBridge(viaTarget, {
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  assert.equal((await viaTarget.d2update.state()).active, true);
  bridge2.dispose();
});

test("shell apply rejection leaves the ready status replaced by error", async () => {
  let shellStatus = null;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {
      throw new Error("disk full");
    },
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  shellStatus({ kind: "ready", build: "v2", at: 1 });
  await target.d2update.restart();
  assert.equal(statuses.at(-1).kind, "error");
  assert.equal(target.location.reloads, 0);
  bridge.dispose();
});

test("shell ready takes precedence over a web build mismatch", async () => {
  let shellStatus = null;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {},
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-new", lockId: "lock-new" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  shellStatus({ kind: "ready", build: "v2", at: 1 });
  const result = await bridge.checkWebUpdate({ force: true });
  assert.equal(result.mismatch, true);
  assert.equal(statuses.length, 1, "no reload status emitted over a ready shell update");
  assert.equal(statuses[0].kind, "ready");
  bridge.dispose();
});

test("shell current/idle/checking status does not overwrite a pending web reload prompt", async () => {
  let shellStatus = null;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {},
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-new", lockId: "lock-new" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  await bridge.checkWebUpdate({ force: true });
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].kind, "reload");

  shellStatus({ kind: "checking", at: 1 });
  shellStatus({ kind: "current", at: 2 });
  shellStatus({ kind: "idle", at: 3 });

  const state = await target.d2update.state();
  assert.equal(state.status.kind, "reload");
  assert.equal(statuses.length, 1, "non-actionable shell statuses do not emit");
  bridge.dispose();
});

test("shell download failure restores a pending web reload prompt", async () => {
  let shellStatus = null;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {},
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-new", lockId: "lock-new" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  await bridge.checkWebUpdate({ force: true });

  shellStatus({ kind: "downloading", percent: 20, at: 1 });
  assert.equal((await target.d2update.state()).status.kind, "downloading");
  shellStatus({ kind: "error", at: 2 });

  const state = await target.d2update.state();
  assert.equal(state.status.kind, "reload");
  assert.equal(state.status.build, "build-new");
  assert.equal(state.ready, null);
  assert.equal(statuses.at(-1).kind, "reload");
  bridge.dispose();
});

test("shell ready emitted after web reload supersedes reload and restart applies shell update", async () => {
  let shellStatus = null;
  let applied = 0;
  const shell = {
    onStatus(listener) {
      shellStatus = listener;
      return () => {};
    },
    async apply() {
      applied += 1;
    },
  };
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    shellUpdate: shell,
    fetch: async () => jsonResponse({ build: "build-new", lockId: "lock-new" }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  await bridge.checkWebUpdate({ force: true });
  shellStatus({ kind: "ready", build: "0.2.2", at: 1 });

  let state = await target.d2update.state();
  assert.equal(state.status.kind, "ready");
  assert.equal(state.ready, "0.2.2");

  await target.d2update.restart();
  assert.equal(applied, 1);
  assert.equal(target.location.reloads, 0);
  state = await target.d2update.state();
  assert.equal(state.status.kind, "installing");
  bridge.dispose();
});

test("setCheck(false) pauses background polling and persists the preference", async () => {
  let calls = 0;
  const target = makeTarget({ __d2Build: "build-x", __d2LockId: null });
  const storage = target.localStorage;
  const bridge = installUpdateBridge(target, {
    fetch: async () => {
      calls += 1;
      return jsonResponse({ build: "build-x", lockId: null });
    },
    pollMs: 10,
    minGapMs: 0,
  });
  try {
    await delay(40);
    assert.ok(calls >= 1, "background polling runs while enabled");
    assert.equal((await target.d2update.state()).check, true);

    await target.d2update.setCheck(false);
    assert.equal((await target.d2update.state()).check, false);
    assert.equal(storage.getItem("d2s:auto-update"), "false");
    const pausedAt = calls;
    await delay(40);
    assert.equal(calls, pausedAt, "polling stops after setCheck(false)");

    await target.d2update.setCheck(true);
    assert.equal(storage.getItem("d2s:auto-update"), "true");
    await delay(40);
    assert.ok(calls > pausedAt, "polling resumes after setCheck(true)");
  } finally {
    bridge.dispose();
  }
});

test("the stored auto-update preference is honored on install", () => {
  const target = makeTarget();
  target.localStorage = fakeStorage({ "d2s:auto-update": "false" });
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({}),
    pollMs: 1e9,
    checkOnStart: false,
  });
  return target.d2update.state().then((state) => {
    assert.equal(state.check, false);
    bridge.dispose();
  });
});

test("installation performs an initial /build.json check", async () => {
  const fetchCalls = [];
  const target = makeTarget();
  const bridge = installUpdateBridge(target, {
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      return jsonResponse({ build: "build-old", lockId: "lock-old" });
    },
    pollMs: 1e9,
  });
  try {
    await delay(0);
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, "/build.json");
    assert.equal(fetchCalls[0].init.cache, "no-store");
  } finally {
    bridge.dispose();
  }
});

test("matching /build.json check sends skipWaiting to an already-waiting SW without reloading", async () => {
  const posted = [];
  let customReloads = 0;
  const target = makeTarget({ __d2Build: "build-old", __d2LockId: "lock-old" });
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    reload: () => {
      customReloads += 1;
    },
    serviceWorker: {
      async getRegistration() {
        return {
          waiting: {
            postMessage(message) {
              posted.push(message);
            },
          },
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));

  try {
    const result = await bridge.checkWebUpdate({ force: true });
    assert.deepEqual(result, {
      ok: true,
      mismatch: false,
      served: { build: "build-old", lockId: "lock-old" },
    });
    await delay(0);
    assert.deepEqual(posted, [{ type: "d2s:sw:skipWaiting" }]);
    assert.equal(customReloads, 0);
    assert.equal(target.location.reloads, 0);
    assert.equal(statuses.length, 0);
  } finally {
    bridge.dispose();
  }
});

test("matching /build.json check attaches one-shot statechange on installing SW and skips waiting when installed", async () => {
  const posted = [];
  let customReloads = 0;
  const listeners = new Set();
  const installing = {
    state: "installing",
    addEventListener(type, fn) {
      if (type === "statechange") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "statechange") listeners.delete(fn);
    },
    postMessage(message) {
      posted.push(message);
    },
  };
  const target = makeTarget({ __d2Build: "build-old", __d2LockId: "lock-old" });
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: "build-old", lockId: "lock-old" }),
    reload: () => {
      customReloads += 1;
    },
    serviceWorker: {
      async getRegistration() {
        return { installing };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });

  try {
    const result = await bridge.checkWebUpdate({ force: true });
    assert.equal(result.ok, true);
    assert.equal(result.mismatch, false);
    await delay(0);
    assert.equal(listeners.size, 1);
    assert.deepEqual(posted, []);

    // Non-installed transition keeps listener attached without posting.
    for (const fn of [...listeners]) fn();
    assert.equal(listeners.size, 1);
    assert.deepEqual(posted, []);

    // Transition to "installed" posts skipWaiting once and detaches the listener.
    installing.state = "installed";
    for (const fn of [...listeners]) fn();
    assert.equal(listeners.size, 0);
    assert.deepEqual(posted, [{ type: "d2s:sw:skipWaiting" }]);
    assert.equal(customReloads, 0);
    assert.equal(target.location.reloads, 0);
  } finally {
    bridge.dispose();
  }
});

test("installing SW does not skipWaiting if status becomes reload or ready before installed", async () => {
  const posted = [];
  let customReloads = 0;
  let nextBuild = "build-old";
  const listeners = new Set();
  const installing = {
    state: "installing",
    addEventListener(type, fn) {
      if (type === "statechange") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "statechange") listeners.delete(fn);
    },
    postMessage(message) {
      posted.push(message);
    },
  };
  const target = makeTarget({ __d2Build: "build-old", __d2LockId: "lock-old" });
  const bridge = installUpdateBridge(target, {
    fetch: async () => jsonResponse({ build: nextBuild, lockId: "lock-old" }),
    reload: () => {
      customReloads += 1;
    },
    serviceWorker: {
      async getRegistration() {
        return { installing };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });

  try {
    await bridge.checkWebUpdate({ force: true });
    await delay(0);
    assert.equal(listeners.size, 1);

    nextBuild = "build-new";
    const mismatch = await bridge.checkWebUpdate({ force: true });
    assert.equal(mismatch.mismatch, true);

    installing.state = "installed";
    for (const fn of [...listeners]) fn();
    assert.equal(listeners.size, 0);
    assert.deepEqual(posted, []);
    assert.equal(customReloads, 0);
  } finally {
    bridge.dispose();
  }
});

test("the build check resolves relative to the preview page base", async () => {
  const fetchCalls = [];
  const target = makeTarget({
    document: { baseURI: "https://site.example/next/play/" },
  });
  const bridge = installUpdateBridge(target, {
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      return jsonResponse({ build: "build-old", lockId: "lock-old" });
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  try {
    await bridge.checkWebUpdate({ force: true });
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, "https://site.example/next/build.json");
  } finally {
    bridge.dispose();
  }
});
