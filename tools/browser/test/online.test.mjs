import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createMirror } from "../shim/storage.js";
import { installUpdateBridge } from "../shim/bridge-update.js";
import {
  parseSignInHash,
  challenge,
  createVerifier,
  exchangeCode,
  onlineBuildState,
  createOnline,
  sessionToken,
  storePendingSignIn,
  takePendingSignIn,
  clearPendingSignIn,
  SIGNIN_VERIFIER_KEY,
  SIGNIN_BASE_KEY,
} from "../shim/online.js";

test("parses the sign-in hash the d2s server returns", () => {
  assert.deepEqual(parseSignInHash("#d2s-signin=abc"), { code: "abc" });
  assert.deepEqual(parseSignInHash("#d2s-signin-error=cancelled"), { error: "cancelled" });
  assert.equal(parseSignInHash(""), null);
});
test("the challenge is the base64url SHA-256 of the verifier", async () => {
  assert.equal(await challenge("hello"), "LPJNul-wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ");
});
test("build matching is online-only", () => {
  assert.equal(onlineBuildState("1.0.0", "1.0.0"), "ok");
  assert.equal(onlineBuildState("1.0.0", "1.0.1"), "mismatch");
});

function fakeBackend() {
  const puts = [];
  return {
    puts,
    loadAll: async () => ({}),
    put: async (key, value) => {
      puts.push([key, value]);
    },
  };
}

function fakeStorage() {
  const map = new Map();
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

function fakeLocation(origin = "https://play.example") {
  return {
    origin,
    assigned: null,
    assign(url) {
      this.assigned = url;
    },
  };
}

test("the verifier is 32 random bytes base64url", () => {
  const a = createVerifier();
  const b = createVerifier();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.match(b, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
});

test("parseSignInHash ignores unrelated hashes and accepts a bare payload", () => {
  assert.equal(parseSignInHash("#foo=bar"), null);
  assert.equal(parseSignInHash(undefined), null);
  assert.deepEqual(parseSignInHash("d2s-signin=xyz"), { code: "xyz" });
  assert.deepEqual(parseSignInHash("#d2s-signin=abc&d2s-signin-error=denied"), {
    error: "denied",
  });
});

test("onlineBuildState treats an unknown server build as ok", () => {
  assert.equal(onlineBuildState("20261224.1-fork.1", null), "ok");
  assert.equal(onlineBuildState("20261224.1-fork.1", "20261224.1-fork.1"), "ok");
  assert.equal(onlineBuildState("20261224.1-fork.1", "20261224.1-fork.2"), "mismatch");
});

test("signIn stores the verifier and sends the browser to the server", async () => {
  const mirror = createMirror(fakeBackend());
  const storage = fakeStorage();
  const location = fakeLocation();
  const online = createOnline({ mirror, sessionStorage: storage, location });

  await online.signIn("https://d2s.example/", "20261224.1-fork.1", "google", "en");

  const verifier = storage.getItem(SIGNIN_VERIFIER_KEY);
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(storage.getItem(SIGNIN_BASE_KEY), "https://d2s.example");
  const page = "https://play.example/shim/signin.html";
  assert.equal(
    location.assigned,
    `https://d2s.example/auth/google/start?to=${encodeURIComponent(page)}&app=${await challenge(verifier)}`,
  );

  online.cancel();
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), null);
  assert.equal(storage.getItem(SIGNIN_BASE_KEY), null);
});

test("cancel abandons a redirect still waiting on the challenge", async () => {
  const mirror = createMirror(fakeBackend());
  const storage = fakeStorage();
  const location = fakeLocation();
  const online = createOnline({ mirror, sessionStorage: storage, location });

  const pending = online.signIn("https://d2s.example", "build", "discord", "ko");
  online.cancel();
  await pending;

  assert.equal(location.assigned, null);
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), null);
});

test("the pending verifier and base are read once then cleared", () => {
  const storage = fakeStorage();
  assert.equal(storePendingSignIn({ verifier: "v", base: "https://d2s.example" }, storage), true);
  assert.deepEqual(takePendingSignIn(storage), { verifier: "v", base: "https://d2s.example" });
  assert.equal(takePendingSignIn(storage), null);

  storePendingSignIn({ verifier: "w", base: "" }, storage);
  clearPendingSignIn(storage);
  assert.equal(takePendingSignIn(storage), null);
});

test("request sends the bearer token, build header and JSON body", async () => {
  const mirror = createMirror(fakeBackend());
  mirror.set("session", "tok123");
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return { status: 200, ok: true, text: async () => '{"ok":true}' };
  };
  const online = createOnline({ mirror, fetch });
  assert.equal(online.token(), "tok123");

  const res = await online.request(
    "https://d2s.example",
    "20261224.1-fork.1",
    "POST",
    "/v1/me",
    '{"a":1}',
  );

  assert.deepEqual(res, { status: 200, body: '{"ok":true}' });
  assert.equal(calls[0].url, "https://d2s.example/v1/me");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.credentials, "include");
  assert.equal(calls[0].init.headers.authorization, "Bearer tok123");
  assert.equal(calls[0].init.headers["x-d2s-build"], "20261224.1-fork.1");
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  assert.equal(calls[0].init.body, '{"a":1}');

  // Object bodies are serialized, and GET requests carry no body/content-type.
  await online.request("https://d2s.example", "b", "GET", "/v1/notice");
  assert.equal(calls[1].init.body, undefined);
  assert.equal(calls[1].init.headers["content-type"], undefined);
  await online.request("https://d2s.example", "b", "POST", "/v1/claim", { saves: [] });
  assert.equal(calls[2].init.body, '{"saves":[]}');
});

test("request sends the injected fork build, not the game-supplied stock build", async () => {
  const mirror = createMirror(fakeBackend());
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return { status: 200, ok: true, text: async () => "{}" };
  };
  const online = createOnline({
    mirror,
    fetch,
    build: "20261222.1-fork.1",
  });

  await online.request("https://d2s.example", "20261222.1 ·64d7f79a4", "GET", "/v1/me");
  assert.equal(calls[0].init.headers["x-d2s-build"], "20261222.1-fork.1");
  // The game-supplied stock build argument never wins over the injected one.
  await online.request("https://d2s.example", "20261222.1", "POST", "/v1/me", "{}");
  assert.equal(calls[1].init.headers["x-d2s-build"], "20261222.1-fork.1");

  // Global __d2Build is honored when no build is injected.
  const previous = globalThis.__d2Build;
  try {
    globalThis.__d2Build = "20261222.1-fork.2";
    const viaGlobal = createOnline({ mirror, fetch });
    await viaGlobal.request("https://d2s.example", "20261222.1", "GET", "/v1/notice");
    assert.equal(calls[2].init.headers["x-d2s-build"], "20261222.1-fork.2");
  } finally {
    if (previous === undefined) delete globalThis.__d2Build;
    else globalThis.__d2Build = previous;
  }
});

test("request clears the stored token on 401", async () => {
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  mirror.set("session", "tok123");
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return {
      status: calls.length === 1 ? 401 : 200,
      ok: calls.length !== 1,
      text: async () => (calls.length === 1 ? '{"error":"bad_session"}' : '{"shut":false}'),
    };
  };
  const online = createOnline({ mirror, fetch });

  const res = await online.request("https://d2s.example", "build", "GET", "/v1/me");
  assert.deepEqual(res, { status: 401, body: '{"error":"bad_session"}' });
  assert.equal(online.token(), null);
  assert.equal(sessionToken(mirror), null);
  assert.equal(mirror.get("session"), "");
  assert.deepEqual(backend.puts.at(-1), ["session", ""]);
  assert.equal(calls[0].init.headers.authorization, "Bearer tok123");

  await online.request("https://d2s.example", "build", "GET", "/v1/notice");
  assert.equal(calls[1].init.headers.authorization, undefined);
});

test("request drops the session on sign-out and account deletion", async () => {
  const mirror = createMirror(fakeBackend());
  mirror.set("session", "tok123");
  let calls = 0;
  const fetch = async () => {
    calls++;
    return { status: 200, ok: true, text: async () => "{}" };
  };
  const online = createOnline({ mirror, fetch });

  await online.request("https://d2s.example", "build", "POST", "/v1/auth/sign-out");
  assert.equal(online.token(), null);

  mirror.set("session", "tok456");
  await online.request("https://d2s.example", "build", "DELETE", "/v1/me");
  assert.equal(online.token(), null);
  assert.equal(calls, 2);
});

test("request reports an unreachable server as status null", async () => {
  const mirror = createMirror(fakeBackend());
  mirror.set("session", "tok123");
  const fetch = async () => {
    throw new Error("offline");
  };
  const online = createOnline({ mirror, fetch });
  const res = await online.request("https://d2s.example", "build", "GET", "/v1/me");
  assert.deepEqual(res, { status: null, body: null });
  assert.equal(online.token(), "tok123");
});

test("request keeps the bearer token the handoff answers with", async () => {
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return {
      status: 200,
      ok: true,
      text: async () =>
        JSON.stringify({ account: { id: "a" }, provider: "google", session: { token: "sess-token" } }),
    };
  };
  const online = createOnline({ mirror, fetch });

  const res = await online.request("https://d2s.example", "build", "POST", "/v1/auth/handoff", {
    code: "the-code",
    verifier: "the-verifier",
  });

  assert.equal(online.token(), "sess-token");
  assert.deepEqual(backend.puts.at(-1), ["session", "sess-token"]);
  assert.deepEqual(JSON.parse(res.body), { account: { id: "a" }, provider: "google", session: {} });
  assert.equal(calls[0].init.headers.authorization, undefined);

  await online.request("https://d2s.example", "build", "POST", "/v1/place");
  assert.equal(calls[1].init.headers.authorization, "Bearer sess-token");
});

test("request stores tokens issued by the other auth endpoints too", async () => {
  const mirror = createMirror(fakeBackend());
  const fetch = async (url) => ({
    status: 200,
    ok: true,
    text: async () =>
      JSON.stringify({
        account: { id: "a" },
        session: { token: url.endsWith("/email/verify") ? "email-token" : "live-token" },
      }),
  });
  const online = createOnline({ mirror, fetch });

  await online.request("https://d2s.example", "build", "POST", "/v1/auth/email/verify", {});
  assert.equal(online.token(), "email-token");
  await online.request("https://d2s.example", "build", "POST", "/v1/auth/live", {});
  assert.equal(online.token(), "live-token");
});

test("exchangeCode POSTs the code and verifier for a bearer token", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ account: { id: "a" }, session: { token: "sess-token" } }),
    };
  };

  const out = await exchangeCode({
    fetch,
    base: "https://d2s.example/",
    code: "the-code",
    verifier: "the-verifier",
  });

  assert.deepEqual(out, { token: "sess-token" });
  assert.equal(calls[0].url, "https://d2s.example/v1/auth/handoff");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    code: "the-code",
    verifier: "the-verifier",
    session: "bearer",
  });
});

test("exchangeCode reports the server error", async () => {
  const fetch = async () => ({
    ok: false,
    status: 401,
    text: async () => '{"error":"cancelled"}',
  });
  await assert.rejects(
    exchangeCode({ fetch, base: "https://d2s.example", code: "c", verifier: "v" }),
    /cancelled/,
  );
});

test("request sends x-d2s-kit from global __d2KitId or injected kit and omits it when absent", async () => {
  const hadKit = Object.prototype.hasOwnProperty.call(globalThis, "__d2KitId");
  const previousKit = globalThis.__d2KitId;
  try {
    delete globalThis.__d2KitId;
    const mirror = createMirror(fakeBackend());
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, init });
      return { status: 200, ok: true, text: async () => "{}" };
    };

    const online = createOnline({ mirror, fetch });
    await online.request("https://d2s.example", "20261224.1-fork.1", "GET", "/v1/me");
    assert.equal(calls[0].init.headers["x-d2s-build"], "20261224.1-fork.1");
    assert.equal("x-d2s-kit" in calls[0].init.headers, false);

    globalThis.__d2KitId = " 20261222.1-64d7f79a4-3165e2c388eb ";
    await online.request("https://d2s.example", "20261224.1-fork.1", "GET", "/v1/me");
    assert.equal(
      calls[1].init.headers["x-d2s-kit"],
      "20261222.1-64d7f79a4-3165e2c388eb",
    );

    globalThis.__d2KitId = "   ";
    await online.request("https://d2s.example", "20261224.1-fork.1", "GET", "/v1/me");
    assert.equal("x-d2s-kit" in calls[2].init.headers, false);

    globalThis.__d2KitId = "kit-global";
    const injected = createOnline({ mirror, fetch, kit: "kit-injected" });
    await injected.request("https://d2s.example", "20261224.1-fork.1", "GET", "/v1/me");
    assert.equal(calls[3].init.headers["x-d2s-kit"], "kit-injected");
  } finally {
    if (hadKit) globalThis.__d2KitId = previousKit;
    else delete globalThis.__d2KitId;
  }
});

test("exchangeCode sends x-d2s-build and x-d2s-kit and tolerates missing globals", async () => {
  const hadBuild = Object.prototype.hasOwnProperty.call(globalThis, "__d2Build");
  const previousBuild = globalThis.__d2Build;
  const hadKit = Object.prototype.hasOwnProperty.call(globalThis, "__d2KitId");
  const previousKit = globalThis.__d2KitId;
  try {
    delete globalThis.__d2Build;
    delete globalThis.__d2KitId;
    const calls = [];
    const fetch = async (url, init) => {
      calls.push({ url, init });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ session: { token: "t" } }),
      };
    };

    await exchangeCode({ fetch, base: "https://d2s.example", code: "c", verifier: "v" });
    assert.equal(calls[0].init.headers["content-type"], "application/json");
    assert.equal("x-d2s-build" in calls[0].init.headers, false);
    assert.equal("x-d2s-kit" in calls[0].init.headers, false);

    await exchangeCode({
      fetch,
      base: "https://d2s.example",
      code: "c",
      verifier: "v",
      build: "20261224.1-fork.1",
      kit: "kit-injected",
    });
    assert.equal(calls[1].init.headers["x-d2s-build"], "20261224.1-fork.1");
    assert.equal(calls[1].init.headers["x-d2s-kit"], "kit-injected");

    globalThis.__d2Build = "20261224.1-fork.2";
    globalThis.__d2KitId = "kit-global";
    await exchangeCode({ fetch, base: "https://d2s.example", code: "c", verifier: "v" });
    assert.equal(calls[2].init.headers["x-d2s-build"], "20261224.1-fork.2");
    assert.equal(calls[2].init.headers["x-d2s-kit"], "kit-global");

    // Explicit build wins over the global; blank kit is never sent.
    globalThis.__d2KitId = "   ";
    await exchangeCode({
      fetch,
      base: "https://d2s.example",
      code: "c",
      verifier: "v",
      build: "20261224.1-fork.3",
    });
    assert.equal(calls[3].init.headers["x-d2s-build"], "20261224.1-fork.3");
    assert.equal("x-d2s-kit" in calls[3].init.headers, false);
  } finally {
    if (hadBuild) globalThis.__d2Build = previousBuild;
    else delete globalThis.__d2Build;
    if (hadKit) globalThis.__d2KitId = previousKit;
    else delete globalThis.__d2KitId;
  }
});

function fakeLocalStorage() {
  const map = new Map();
  return {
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

test("online run start is blocked on a build mismatch and surfaces the reload prompt", async () => {
  const target = {
    __d2Build: "build-old",
    __d2LockId: "lock-old",
    localStorage: fakeLocalStorage(),
    location: { reload() {} },
  };
  const bridge = installUpdateBridge(target, {
    fetch: async () => ({
      ok: true,
      async json() {
        return { build: "build-new", lockId: "lock-new" };
      },
    }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  const backendCalls = [];
  const online = createOnline({
    mirror: createMirror(fakeBackend()),
    fetch: async (...args) => {
      backendCalls.push(args);
      return { status: 200, ok: true, text: async () => "{}" };
    },
    checkBuildMatch: () => bridge.checkWebUpdate({ force: true }),
    onBuildMismatch: (served) => bridge.notifyMismatch(served),
  });
  try {
    const res = await online.request(
      "https://d2s.example",
      "20261222.1-fork.1",
      "POST",
      "/v1/run/softcore/start",
      { cls: "amazon" },
    );
    assert.equal(res.status, 426);
    assert.deepEqual(JSON.parse(res.body), { error: "build_mismatch", build: "build-new" });
    assert.equal(backendCalls.length, 0, "online run start never reaches the server");
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].kind, "reload");
    assert.equal(statuses[0].build, "build-new");
  } finally {
    bridge.dispose();
  }
});

test("webRev-only mismatch does not block starting an online run", async () => {
  const posted = [];
  const statuses = [];
  const target = {
    __d2Build: "build-1",
    __d2LockId: "lock-1",
    __d2WebRev: "rev-old",
    localStorage: fakeLocalStorage(),
    location: {
      reloads: 0,
      reload() {
        this.reloads += 1;
      },
    },
  };
  const bridge = installUpdateBridge(target, {
    fetch: async () => ({
      ok: true,
      async json() {
        return { build: "build-1", lockId: "lock-1", webRev: "rev-new" };
      },
    }),
    serviceWorker: {
      async getRegistration() {
        return {
          waiting: {
            postMessage(message) {
              posted.push(message);
            },
          },
          async update() {},
        };
      },
    },
    pollMs: 1e9,
    checkOnStart: false,
  });
  target.d2update.onStatus((status) => statuses.push(status));
  const calls = [];
  const online = createOnline({
    mirror: createMirror(fakeBackend()),
    fetch: async (url, init) => {
      calls.push({ url, init });
      return { status: 200, ok: true, text: async () => '{"run":"r1"}' };
    },
    checkBuildMatch: () => bridge.checkWebUpdate({ force: true }),
    onBuildMismatch: (served) => bridge.notifyMismatch(served),
  });
  try {
    const res = await online.request(
      "https://d2s.example",
      "20261222.1-fork.1",
      "POST",
      "/v1/run/softcore/start",
      { cls: "amazon" },
    );
    assert.deepEqual(res, { status: 200, body: '{"run":"r1"}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://d2s.example/v1/run/softcore/start");
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].kind, "reload");
    assert.equal(statuses[0].build, "build-1");
    assert.deepEqual(posted, []);
    assert.equal(target.location.reloads, 0);
  } finally {
    bridge.dispose();
  }
});

test("online run start passes through when the build matches", async () => {
  const target = {
    __d2Build: "build-1",
    __d2LockId: "lock-1",
    localStorage: fakeLocalStorage(),
    location: { reload() {} },
  };
  const bridge = installUpdateBridge(target, {
    fetch: async () => ({
      ok: true,
      async json() {
        return { build: "build-1", lockId: "lock-1" };
      },
    }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const calls = [];
  const online = createOnline({
    mirror: createMirror(fakeBackend()),
    fetch: async (url, init) => {
      calls.push({ url, init });
      return { status: 200, ok: true, text: async () => '{"run":"r1"}' };
    },
    checkBuildMatch: () => bridge.checkWebUpdate({ force: true }),
    onBuildMismatch: (served) => bridge.notifyMismatch(served),
  });
  try {
    const res = await online.request(
      "https://d2s.example",
      "20261222.1-fork.1",
      "POST",
      "/v1/run/hardcore/start",
      { cls: "sorceress" },
    );
    assert.deepEqual(res, { status: 200, body: '{"run":"r1"}' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://d2s.example/v1/run/hardcore/start");
  } finally {
    bridge.dispose();
  }
});

test("a server 426 build mismatch forces a /build.json check and emits reload", async () => {
  const target = {
    __d2Build: "build-old",
    __d2LockId: "lock-old",
    localStorage: fakeLocalStorage(),
    location: { reload() {} },
  };
  const bridge = installUpdateBridge(target, {
    fetch: async () => ({
      ok: true,
      async json() {
        return { build: "build-new", lockId: "lock-new" };
      },
    }),
    pollMs: 1e9,
    checkOnStart: false,
  });
  const statuses = [];
  target.d2update.onStatus((status) => statuses.push(status));
  const online = createOnline({
    mirror: createMirror(fakeBackend()),
    fetch: async () => ({
      status: 426,
      ok: false,
      text: async () => '{"error":"stale_build"}',
    }),
    onBuildMismatch: () => bridge.notifyMismatch(),
  });
  try {
    const res = await online.request("https://d2s.example", "b", "GET", "/v1/notice");
    assert.equal(res.status, 426);
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].kind, "reload");
    assert.equal(statuses[0].build, "build-new");
  } finally {
    bridge.dispose();
  }
});

test("signin page clears the sign-in fragment from history right after parsing", () => {
  const html = fs.readFileSync(new URL("../shim/signin.html", import.meta.url), "utf8");
  const parseIdx = html.indexOf("parseSignInHash(location.hash)");
  const clearIdx = html.indexOf('history.replaceState(null, "", location.pathname)');
  assert.ok(parseIdx >= 0);
  assert.ok(clearIdx > parseIdx);
  assert.match(html, /typeof history !== "undefined"/);
});

test("createOnline advances the run bridge version when POST /v1/save/:mode/actions returns a bumped version", async () => {
  const wsRun = {
    async startRun() {
      return { type: "run_start_ack", runId: "r-act-ver", save: { version: 26, gold: 10 }, saveVersion: 26, seed0: 7, pauseBudgetMs: 600000 };
    },
    async requestOfferSeed() { return { seed: 99 }; },
    async commitEpoch() { return { type: "epoch_seed", nextSeed: 1 }; },
    async pauseStart() { return { paused: true }; },
    async pauseEnd() { return { paused: false }; },
    async finishRun() { return { type: "run_queued", saveVersion: 28 }; },
  };
  const online = createOnline({
    mirror: createMirror(fakeBackend()),
    wsRun,
    fetch: async () => ({
      status: 200,
      ok: true,
      text: async () => JSON.stringify({ version: 27, applied: [{ seed: 1, stamp: 2 }], hash: "h27" }),
    }),
  });
  const start = await online.request(
    "https://d2s.example",
    "20261222.1-fork.1",
    "POST",
    "/v1/run/softcore/start",
    { cls: "amazon", kind: "run", difficulty: "normal", tier: 0, data: "d", version: 26, hash: "h26", key: "k" },
  );
  assert.equal(start.status, 200);

  const act = await online.request(
    "https://d2s.example",
    "20261222.1-fork.1",
    "POST",
    "/v1/save/softcore/actions",
    { base: 26, run: "r-act-ver", actions: [{ kind: "sell", cls: "amazon", item: "old" }] },
  );
  assert.equal(act.status, 200);

  const idleBatch = await online.request(
    "https://d2s.example",
    "20261222.1-fork.1",
    "POST",
    "/v1/run/softcore/batch",
    { run: "r-act-ver", n: 1, prev: "", ticks: 0, count: 0, act: 1, turns: "", patch: { base: "h26", ops: [] }, hash: "h27", builtOn: 27, sum: 1, log: null, events: [] },
  );
  assert.equal(idleBatch.status, 200);
  assert.equal(JSON.parse(idleBatch.body).version, 27);
});
