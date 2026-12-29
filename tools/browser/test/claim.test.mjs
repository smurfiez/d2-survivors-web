import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createMirror } from "../shim/storage.js";
import {
  challenge,
  storePendingSignIn,
  sessionToken,
  SIGNIN_VERIFIER_KEY,
} from "../shim/online.js";
import {
  PENDING_CHALLENGE_KEY,
  savePendingChallenge,
  loadPendingChallenge,
  clearPendingChallenge,
  formatClaimError,
  normalizeLookupRows,
  createClaimClient,
  handleOAuthReturn,
  startOAuthSignIn,
  initClaimPage,
} from "../shim/claim.js";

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

function fakeBackend(initial = {}) {
  const puts = [];
  return {
    puts,
    loadAll: async () => ({ ...initial }),
    put: async (key, value) => {
      puts.push([key, value]);
    },
  };
}

function fakeLocation(origin = "https://play.example") {
  return {
    origin,
    pathname: "/claim/",
    hash: "",
    assigned: null,
    assign(url) {
      this.assigned = url;
    },
  };
}

function jsonResponse(status, body) {
  const text = body === undefined ? "" : JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}

function recordingFetch(handler) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const call = { url, init, json: undefined };
    if (init.body) {
      try {
        call.json = JSON.parse(init.body);
      } catch {}
    }
    calls.push(call);
    return handler(url, init, calls.length - 1);
  };
  return { calls, fetch };
}

const BUILD = "20261229.1-fork.1";
const KIT = "kit-abc";
const BASE = "https://api.example";

function makeClient(overrides = {}) {
  let token = overrides.token ?? "tok-1";
  let cleared = 0;
  const clearedTokens = [];
  const { calls, fetch } = recordingFetch(overrides.handler ?? (() => jsonResponse(200, {})));
  const client = createClaimClient({
    fetch,
    base: overrides.base ?? BASE,
    build: overrides.build ?? BUILD,
    kit: overrides.kit ?? KIT,
    getToken: overrides.getToken ?? (() => token),
    setToken: (value) => {
      token = value;
    },
    clearToken: async () => {
      cleared += 1;
      clearedTokens.push(token);
      token = null;
    },
  });
  return {
    client,
    calls,
    getToken: () => token,
    clearedCount: () => cleared,
    clearedTokens,
  };
}

test("pending challenge saves, loads, expires and clears", () => {
  const storage = fakeStorage();
  const data = {
    challengeId: "ch-1",
    nonce: "NONCE-123",
    expiresAt: 2_000_000,
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "softcore",
    extra: "ignored",
  };
  assert.equal(savePendingChallenge(data, storage), true);
  const raw = JSON.parse(storage.getItem(PENDING_CHALLENGE_KEY));
  assert.deepEqual(raw, {
    challengeId: "ch-1",
    nonce: "NONCE-123",
    expiresAt: 2_000_000,
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "softcore",
  });

  const loaded = loadPendingChallenge(storage, 1_999_999);
  assert.equal(loaded.nonce, "NONCE-123");
  assert.equal(loaded.challengeId, "ch-1");

  // At or after expiresAt the pending challenge is auto-cleared.
  assert.equal(loadPendingChallenge(storage, 2_000_000), null);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);

  // Invalid JSON is dropped.
  storage.setItem(PENDING_CHALLENGE_KEY, "{not json");
  assert.equal(loadPendingChallenge(storage, 0), null);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);

  // Missing storage is safe.
  assert.equal(savePendingChallenge(data, null), false);
  assert.equal(loadPendingChallenge(null), null);
  clearPendingChallenge(null);

  savePendingChallenge(data, storage);
  clearPendingChallenge(storage);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);
});

test("normalizeLookupRows handles every response shape consistently", () => {
  const row = { player: "p1", name: "Legacy", mode: "softcore", class: "Sorceress", alreadyClaimed: false };
  assert.deepEqual(normalizeLookupRows({ rows: [row] }), [row]);
  assert.deepEqual(normalizeLookupRows([row]), [row]);
  assert.deepEqual(normalizeLookupRows({ ...row, alreadyClaimed: true }), [
    { ...row, alreadyClaimed: true },
  ]);
  assert.deepEqual(normalizeLookupRows({ rows: row }), [row]);
  assert.deepEqual(normalizeLookupRows({ rows: [] }), []);
  assert.deepEqual(normalizeLookupRows(null), []);
  assert.deepEqual(normalizeLookupRows(undefined), []);
  assert.deepEqual(normalizeLookupRows("nope"), []);
  assert.deepEqual(normalizeLookupRows({ unrelated: true }), []);
});

test("formatClaimError maps every server error code to a user-facing message", () => {
  const codes = [
    "nonce_not_matched",
    "nonce_expired",
    "already_claimed",
    "challenge_used",
    "rate_limited",
    "upstream_unavailable",
    "bad_request",
  ];
  const seen = new Set();
  for (const code of codes) {
    const message = formatClaimError(code);
    assert.equal(typeof message, "string");
    assert.ok(message.length > 10, `${code} has a clear message`);
    assert.ok(!message.includes(code), `${code} message should not leak the raw code`);
    seen.add(message);
  }
  assert.equal(seen.size, codes.length);

  assert.match(formatClaimError("nonce_not_matched"), /d2survivors\.lol/i);
  assert.doesNotMatch(formatClaimError("nonce_not_matched", "ko"), /노드/);
  assert.match(formatClaimError("nonce_not_matched", "ko"), /d2survivors\.lol/);
  assert.match(formatClaimError("nonce_expired"), /expired/i);
  assert.match(formatClaimError("already_claimed"), /already been claimed/i);
  assert.match(formatClaimError("challenge_used"), /already used/i);
  assert.match(formatClaimError("rate_limited"), /too many/i);
  assert.match(formatClaimError("upstream_unavailable"), /unreachable/i);
  assert.match(formatClaimError("bad_request"), /wasn't valid/i);

  const fallback = formatClaimError("mystery_code");
  assert.match(fallback, /mystery_code/);
  assert.match(fallback, /Something went wrong/i);
  assert.match(formatClaimError(""), /Something went wrong/i);
  assert.match(formatClaimError(null), /Something went wrong/i);

  const ko = formatClaimError("nonce_expired", { lang: "ko" });
  assert.match(ko, /[가-힣]/);
  assert.notEqual(ko, formatClaimError("nonce_expired"));
  assert.match(formatClaimError("nonce_expired", "ko"), /[가-힣]/);
});

test("me sends auth headers and clears the token on 401", async () => {
  const ok = makeClient({
    handler: () => jsonResponse(200, { account: { id: "acc-1", name: "Hero" } }),
  });
  const res = await ok.client.me();
  assert.deepEqual(res, {
    ok: true,
    status: 200,
    account: { id: "acc-1", name: "Hero" },
  });
  assert.equal(ok.calls.length, 1);
  assert.equal(ok.calls[0].url, `${BASE}/v1/me`);
  assert.equal(ok.calls[0].init.method, "GET");
  assert.equal(ok.calls[0].init.headers.authorization, "Bearer tok-1");
  assert.equal(ok.calls[0].init.headers["x-d2s-build"], BUILD);
  assert.equal(ok.calls[0].init.headers["x-d2s-kit"], KIT);
  assert.equal(ok.clearedCount(), 0);

  const denied = makeClient({ handler: () => jsonResponse(401, { error: "unauthorized" }) });
  const bad = await denied.client.me();
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 401);
  assert.equal(denied.clearedCount(), 1);
  assert.equal(denied.getToken(), null);
});

test("me falls back to runtime globals for base, build and kit", async () => {
  const prev = {
    base: globalThis.__d2ApiBase,
    build: globalThis.__d2Build,
    kit: globalThis.__d2LockId,
  };
  globalThis.__d2ApiBase = "https://global.example/";
  globalThis.__d2Build = "global-build";
  globalThis.__d2LockId = "global-kit";
  try {
    const { calls, fetch } = recordingFetch(() => jsonResponse(200, { account: { id: "a" } }));
    const client = createClaimClient({ fetch, getToken: () => "t" });
    await client.me();
    assert.equal(calls[0].url, "https://global.example/v1/me");
    assert.equal(calls[0].init.headers["x-d2s-build"], "global-build");
    assert.equal(calls[0].init.headers["x-d2s-kit"], "global-kit");
  } finally {
    if (prev.base === undefined) delete globalThis.__d2ApiBase;
    else globalThis.__d2ApiBase = prev.base;
    if (prev.build === undefined) delete globalThis.__d2Build;
    else globalThis.__d2Build = prev.build;
    if (prev.kit === undefined) delete globalThis.__d2LockId;
    else globalThis.__d2LockId = prev.kit;
  }
});

test("signOut posts with headers then clears the session even when the call fails", async () => {
  const ok = makeClient({ handler: () => jsonResponse(200, { ok: true }) });
  await ok.client.signOut();
  assert.equal(ok.calls[0].url, `${BASE}/v1/auth/sign-out`);
  assert.equal(ok.calls[0].init.method, "POST");
  assert.equal(ok.calls[0].init.headers.authorization, "Bearer tok-1");
  assert.equal(ok.calls[0].init.headers["x-d2s-build"], BUILD);
  assert.equal(ok.calls[0].init.headers["x-d2s-kit"], KIT);
  assert.equal(ok.clearedCount(), 1);
  assert.equal(ok.getToken(), null);

  const offline = makeClient({
    handler: () => {
      throw new Error("offline");
    },
  });
  await offline.client.signOut();
  assert.equal(offline.clearedCount(), 1);
  assert.equal(offline.getToken(), null);
});

test("status() maps 404 to unclaimed and 200 to claimed with snapshots", async () => {
  const unclaimed = makeClient({ handler: () => jsonResponse(404, { error: "not_found" }) });
  assert.deepEqual(await unclaimed.client.status(), { claimed: false });
  assert.equal(unclaimed.calls[0].url, `${BASE}/v1/legacy/claim/status`);
  assert.equal(unclaimed.calls[0].init.method, "GET");
  assert.equal(unclaimed.calls[0].init.headers.authorization, "Bearer tok-1");

  const claim = { id: "c-1", originalName: "Legacy", legacyPlayerId: "p-1", status: "claimed" };
  const snapshots = [{ name: "Hero", level: 99, className: "Sorceress", mode: "softcore" }];
  const claimed = makeClient({
    handler: () => jsonResponse(200, { claim, snapshots }),
  });
  assert.deepEqual(await claimed.client.status(), { claimed: true, claim, snapshots });

  const expired = makeClient({ handler: () => jsonResponse(401, { error: "unauthorized" }) });
  await assert.rejects(
    () => expired.client.status(),
    (err) => err.code === "unauthorized" && err.status === 401,
  );
  assert.equal(expired.clearedCount(), 1);
});

test("lookup() queries name and mode and normalizes rows", async () => {
  const row = { player: "p-1", name: "Legacy", mode: "hardcore", class: "Barbarian", alreadyClaimed: false };
  const multi = makeClient({ handler: () => jsonResponse(200, { rows: [row] }) });
  const res = await multi.client.lookup({ name: "Legacy One", mode: "hardcore" });
  assert.deepEqual(res, { rows: [row] });
  assert.equal(
    multi.calls[0].url,
    `${BASE}/v1/legacy/lookup?name=Legacy%20One&mode=hardcore`,
  );
  assert.equal(multi.calls[0].init.method, "GET");

  const single = makeClient({ handler: () => jsonResponse(200, row) });
  assert.deepEqual(await single.client.lookup({ name: "Legacy", mode: "auto" }), { rows: [row] });

  const bare = makeClient({ handler: () => jsonResponse(200, [row]) });
  assert.deepEqual(await bare.client.lookup({ name: "Legacy", mode: "weird" }), { rows: [row] });
  assert.equal(bare.calls[0].url, `${BASE}/v1/legacy/lookup?name=Legacy&mode=auto`);

  const failed = makeClient({ handler: () => jsonResponse(429, { error: "rate_limited" }) });
  await assert.rejects(
    () => failed.client.lookup({ name: "Legacy", mode: "auto" }),
    (err) => err.code === "rate_limited" && err.status === 429,
  );
});

test("start() sends the exact payload and returns the challenge shape", async () => {
  const started = {
    challengeId: "ch-1",
    nonce: "ABC123",
    expiresAt: 1_900_000_000_000,
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "hardcore",
    ignored: true,
  };
  const { client, calls } = makeClient({ handler: () => jsonResponse(200, started) });
  const res = await client.start({
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "hardcore",
  });
  assert.deepEqual(calls[0].json, {
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "hardcore",
  });
  assert.equal(calls[0].url, `${BASE}/v1/legacy/claim/start`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.authorization, "Bearer tok-1");
  assert.equal(calls[0].init.headers["content-type"], "application/json");
  assert.deepEqual(res, {
    challengeId: "ch-1",
    nonce: "ABC123",
    expiresAt: 1_900_000_000_000,
    legacyPlayerId: "p-1",
    originalName: "Legacy",
    searchMode: "hardcore",
  });

  for (const [status, code] of [
    [409, "already_claimed"],
    [400, "bad_request"],
    [429, "rate_limited"],
  ]) {
    const errorClient = makeClient({ handler: () => jsonResponse(status, { error: code }) });
    await assert.rejects(
      () =>
        errorClient.client.start({
          legacyPlayerId: "p-1",
          originalName: "Legacy",
          searchMode: "softcore",
        }),
      (err) => {
        assert.equal(err.code, code);
        assert.equal(err.status, status);
        assert.equal(err.body.error, code);
        return true;
      },
    );
  }
});

test("verify() sends challengeId and propagates every server error code", async () => {
  const result = {
    ok: true,
    claim: { id: "c-1", status: "claimed" },
    status: "claimed",
    count: 3,
    fetched: 3,
    partial: false,
  };
  const ok = makeClient({ handler: () => jsonResponse(200, result) });
  const res = await ok.client.verify({ challengeId: "ch-1" });
  assert.deepEqual(ok.calls[0].json, { challengeId: "ch-1" });
  assert.equal(ok.calls[0].url, `${BASE}/v1/legacy/claim/verify`);
  assert.equal(ok.calls[0].init.method, "POST");
  assert.equal(ok.calls[0].init.headers.authorization, "Bearer tok-1");
  assert.deepEqual(res, result);

  for (const [status, code] of [
    [400, "nonce_not_matched"],
    [410, "nonce_expired"],
    [409, "already_claimed"],
    [409, "challenge_used"],
    [429, "rate_limited"],
    [502, "upstream_unavailable"],
  ]) {
    const errorClient = makeClient({ handler: () => jsonResponse(status, { error: code }) });
    await assert.rejects(
      () => errorClient.client.verify({ challengeId: "ch-1" }),
      (err) => {
        assert.equal(err.name, "ClaimError");
        assert.equal(err.code, code);
        assert.equal(err.status, status);
        return true;
      },
    );
  }
});

test("resync() sends optional claimId and normalizes the result", async () => {
  const result = {
    ok: true,
    claim: { id: "c-1" },
    status: "claimed",
    count: 4,
    fetched: 4,
    partial: true,
  };
  const withId = makeClient({ handler: () => jsonResponse(200, result) });
  const res = await withId.client.resync({ claimId: "c-1" });
  assert.deepEqual(withId.calls[0].json, { claimId: "c-1" });
  assert.equal(withId.calls[0].url, `${BASE}/v1/legacy/claim/resync`);
  assert.equal(withId.calls[0].init.method, "POST");
  assert.equal(withId.calls[0].init.headers.authorization, "Bearer tok-1");
  assert.deepEqual(res, result);

  const noId = makeClient({ handler: () => jsonResponse(200, result) });
  await noId.client.resync();
  assert.deepEqual(noId.calls[0].json, {});

  const failed = makeClient({
    handler: () => jsonResponse(502, { error: "upstream_unavailable" }),
  });
  await assert.rejects(
    () => failed.client.resync({ claimId: "c-1" }),
    (err) => err.code === "upstream_unavailable" && err.status === 502,
  );
});

test("handleOAuthReturn exchanges the code, writes session and flushes the mirror", async () => {
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  const storage = fakeStorage();
  storePendingSignIn({ verifier: "ver-1", base: BASE }, storage);
  const location = fakeLocation();
  const history = {
    calls: [],
    replaceState(...args) {
      this.calls.push(args);
    },
  };
  const { calls, fetch } = recordingFetch((url, init) => {
    if (url === `${BASE}/v1/auth/handoff`) {
      assert.deepEqual(JSON.parse(init.body), {
        code: "code-123",
        verifier: "ver-1",
        session: "bearer",
      });
      return jsonResponse(200, { session: { token: "tok-9" } });
    }
    throw new Error(`unexpected fetch ${url}`);
  });

  const result = await handleOAuthReturn({
    hash: "#d2s-signin=code-123",
    location,
    history,
    storage,
    mirror,
    fetch,
    base: BASE,
    build: BUILD,
    kit: KIT,
  });

  assert.deepEqual(result, { status: "signed_in" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers["x-d2s-build"], BUILD);
  assert.equal(calls[0].init.headers["x-d2s-kit"], KIT);
  assert.equal(sessionToken(mirror), "tok-9");
  assert.deepEqual(backend.puts.at(-1), ["session", "tok-9"]);
  assert.deepEqual(history.calls, [[null, "", "/claim/"]]);
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), null);
});

test("handleOAuthReturn error hash clears the pending verifier and reports the error", async () => {
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  const storage = fakeStorage();
  storePendingSignIn({ verifier: "ver-1", base: BASE }, storage);
  const history = {
    calls: [],
    replaceState(...args) {
      this.calls.push(args);
    },
  };
  const { calls, fetch } = recordingFetch(() => {
    throw new Error("fetch should not be called");
  });

  const result = await handleOAuthReturn({
    hash: "#d2s-signin-error=denied",
    location: fakeLocation(),
    history,
    storage,
    mirror,
    fetch,
    base: BASE,
    build: BUILD,
    kit: KIT,
  });

  assert.deepEqual(result, { status: "error", error: "denied" });
  assert.equal(calls.length, 0);
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), null);
  assert.equal(sessionToken(mirror), null);
  assert.deepEqual(backend.puts, []);
  assert.deepEqual(history.calls, [[null, "", "/claim/"]]);
});

test("handleOAuthReturn with a missing or unrelated hash is a no-op", async () => {
  const mirror = createMirror(fakeBackend());
  const storage = fakeStorage();
  storePendingSignIn({ verifier: "ver-1", base: BASE }, storage);
  const history = {
    calls: [],
    replaceState(...args) {
      this.calls.push(args);
    },
  };
  const { calls, fetch } = recordingFetch(() => {
    throw new Error("fetch should not be called");
  });

  for (const hash of ["", "#unrelated=1"]) {
    const result = await handleOAuthReturn({
      hash,
      location: fakeLocation(),
      history,
      storage,
      mirror,
      fetch,
      base: BASE,
    });
    assert.deepEqual(result, { status: "none" });
  }
  assert.equal(calls.length, 0);
  assert.equal(history.calls.length, 0);
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), "ver-1");
});

test("handleOAuthReturn reports expired pending sign-in and handoff failures", async () => {
  const mirror = createMirror(fakeBackend());
  const history = { calls: [], replaceState(...args) { this.calls.push(args); } };
  const noPending = recordingFetch(() => {
    throw new Error("fetch should not be called");
  });
  const expired = await handleOAuthReturn({
    hash: "#d2s-signin=code-1",
    location: fakeLocation(),
    history,
    storage: fakeStorage(),
    mirror,
    fetch: noPending.fetch,
    base: BASE,
  });
  assert.deepEqual(expired, { status: "error", error: "signin_expired" });
  assert.equal(noPending.calls.length, 0);

  const storage = fakeStorage();
  storePendingSignIn({ verifier: "ver-2", base: BASE }, storage);
  const failed = recordingFetch(() =>
    jsonResponse(400, { error: "invalid_code" }),
  );
  const errorResult = await handleOAuthReturn({
    hash: "#d2s-signin=code-2",
    location: fakeLocation(),
    history,
    storage,
    mirror,
    fetch: failed.fetch,
    base: BASE,
    build: BUILD,
    kit: KIT,
  });
  assert.deepEqual(errorResult, { status: "error", error: "invalid_code" });
  assert.equal(sessionToken(mirror), null);
  assert.equal(storage.getItem(SIGNIN_VERIFIER_KEY), null);
});

test("startOAuthSignIn stores the PKCE verifier and redirects to /auth/<provider>/start", async () => {
  for (const provider of ["google", "discord", "passkey"]) {
    const storage = fakeStorage();
    const location = fakeLocation("https://play.example");
    const url = await startOAuthSignIn({
      provider,
      base: `${BASE}/`,
      location,
      storage,
    });
    const verifier = storage.getItem(SIGNIN_VERIFIER_KEY);
    assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(storage.getItem("d2s:online-base"), BASE);
    const expected = `${BASE}/auth/${provider}/start?to=${encodeURIComponent("https://play.example/claim/")}&app=${encodeURIComponent(await challenge(verifier))}`;
    assert.equal(location.assigned, expected);
    assert.equal(url, expected);
  }
  await assert.rejects(
    () =>
      startOAuthSignIn({
        provider: "email",
        base: BASE,
        location: fakeLocation(),
        storage: fakeStorage(),
      }),
    /unsupported_provider/,
  );
});

// --- Minimal fake DOM for initClaimPage smoke tests -------------------------

function fakeElement(tag, init = {}) {
  const el = {
    tagName: String(tag).toUpperCase(),
    id: init.id ?? "",
    hidden: Boolean(init.hidden),
    disabled: false,
    textContent: init.textContent ?? "",
    value: init.value ?? "",
    dataset: init.dataset ?? {},
    attributes: {},
    children: [],
    listeners: new Map(),
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      const ev = { preventDefault() {}, ...event };
      for (const fn of this.listeners.get(type) ?? []) fn(ev);
    },
    setAttribute(key, value) {
      this.attributes[key] = String(value);
    },
    getAttribute(key) {
      return key in this.attributes ? this.attributes[key] : null;
    },
    removeAttribute(key) {
      delete this.attributes[key];
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    replaceChildren(...kids) {
      this.children = [...kids];
    },
  };
  return el;
}

function fakeDocument() {
  const ids = [
    "claim-banner",
    "claim-auth-signed-out",
    "btn-signin-google",
    "btn-signin-discord",
    "btn-signin-passkey",
    "claim-auth-signed-in",
    "claim-account-name",
    "claim-account-id",
    "btn-signout",
    "claim-existing",
    "claim-existing-name",
    "claim-existing-id",
    "claim-existing-status",
    "claim-existing-count",
    "claim-snapshots-body",
    "btn-resync",
    "claim-flow",
    "claim-lookup-form",
    "claim-lookup-name",
    "claim-lookup-mode",
    "btn-lookup",
    "claim-lookup-results",
    "claim-challenge-box",
    "claim-nonce-code",
    "btn-copy-nonce",
    "claim-nonce-countdown",
    "claim-challenge-target",
    "btn-cancel-challenge",
    "btn-verify-claim",
    "claim-step-status",
    "d2s-site-auth",
  ];
  const elements = new Map();
  for (const id of ids) {
    const init = { id };
    if (id === "claim-lookup-mode") init.value = "auto";
    elements.set(id, fakeElement("div", init));
  }
  const langButtons = [
    fakeElement("button", { dataset: { lang: "en" } }),
    fakeElement("button", { dataset: { lang: "ko" } }),
  ];
  const doc = {
    documentElement: { lang: "en" },
    getElementById(id) {
      return elements.get(id) ?? null;
    },
    createElement(tag) {
      return fakeElement(tag);
    },
    querySelectorAll(selector) {
      if (selector === ".lang button") return langButtons;
      return [];
    },
    _elements: elements,
    _langButtons: langButtons,
  };
  return doc;
}

function fakeTimers() {
  const intervals = new Map();
  let nextId = 1;
  return {
    intervals,
    setInterval(fn) {
      const id = nextId++;
      intervals.set(id, fn);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
  };
}

function fakeLocalStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

function initDeps({ fetch, mirror, storage, now, document, timers, clipboard }) {
  return {
    document,
    window: { __d2ApiBase: BASE, __d2Build: BUILD, __d2LockId: KIT },
    location: fakeLocation("https://play.example"),
    history: { calls: [], replaceState(...args) { this.calls.push(args); } },
    storage,
    mirror,
    fetch,
    base: BASE,
    build: BUILD,
    kit: KIT,
    now,
    timers,
    clipboard,
    localStorage: fakeLocalStorage(),
    navigator: { languages: ["en"] },
  };
}

test("initClaimPage returns null without a document", () => {
  assert.equal(initClaimPage(), null);
});

test("initClaimPage signs in, restores a pending challenge, copies and cancels it", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  mirror.set("session", "tok-1", true);
  await mirror.flush();
  const now = { value: 1_000_000 };
  const timers = fakeTimers();
  const copied = [];
  const challengeData = {
    challengeId: "ch-9",
    nonce: "NONCE-9",
    expiresAt: now.value + 125_000,
    legacyPlayerId: "p-9",
    originalName: "LegacyNine",
    searchMode: "hardcore",
  };
  savePendingChallenge(challengeData, storage);

  const { calls, fetch } = recordingFetch((url) => {
    if (url === `${BASE}/v1/me`) {
      return jsonResponse(200, { account: { id: "acc-1", name: "Hero" } });
    }
    if (url === `${BASE}/v1/legacy/claim/status`) {
      return jsonResponse(404, { error: "not_found" });
    }
    throw new Error(`unexpected fetch ${url}`);
  });

  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => now.value,
      document,
      timers,
      clipboard: { writeText: async (text) => copied.push(text) },
    }),
  );
  await controller.ready;

  assert.ok(calls.some((c) => c.url === `${BASE}/v1/me`));
  assert.equal(document.getElementById("claim-auth-signed-in").hidden, false);
  assert.equal(document.getElementById("claim-auth-signed-out").hidden, true);
  assert.equal(document.getElementById("claim-flow").hidden, false);
  assert.equal(document.getElementById("claim-existing").hidden, true);
  assert.equal(document.getElementById("claim-account-name").textContent, "Hero");
  assert.equal(document.getElementById("claim-account-id").textContent, "acc-1");

  // Pending challenge restored with nonce, target and countdown.
  const challengeBox = document.getElementById("claim-challenge-box");
  assert.equal(challengeBox.hidden, false);
  assert.equal(document.getElementById("claim-nonce-code").textContent, "NONCE-9");
  assert.equal(document.getElementById("claim-nonce-countdown").textContent, "2:05");
  assert.match(document.getElementById("claim-challenge-target").textContent, /LegacyNine/);
  assert.equal(document.getElementById("btn-verify-claim").disabled, false);
  assert.equal(timers.intervals.size, 1);

  // Copy nonce writes to the clipboard.
  document.getElementById("btn-copy-nonce").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(copied, ["NONCE-9"]);

  // Language toggle updates document lang, storage and dynamic status text.
  document._langButtons[1].dispatch("click");
  assert.equal(document.documentElement.lang, "ko");
  assert.equal(document._langButtons[1].getAttribute("aria-pressed"), "true");
  assert.equal(document._langButtons[0].getAttribute("aria-pressed"), "false");
  assert.match(document.getElementById("claim-step-status").textContent, /[가-힣]/);

  // Countdown expiry clears the pending challenge, disables verify and shows error.
  now.value += 130_000;
  for (const fn of [...timers.intervals.values()]) fn();
  assert.equal(timers.intervals.size, 0);
  assert.equal(document.getElementById("claim-nonce-countdown").textContent, "0:00");
  assert.equal(document.getElementById("btn-verify-claim").disabled, true);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);
});

test("initClaimPage cancels a pending challenge and clears storage", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  savePendingChallenge(
    {
      challengeId: "ch-2",
      nonce: "NONCE-2",
      expiresAt: Date.now() + 300_000,
      legacyPlayerId: "p-2",
      originalName: "LegacyTwo",
      searchMode: "softcore",
    },
    storage,
  );
  const { fetch } = recordingFetch((url) => {
    if (url === `${BASE}/v1/me`) return jsonResponse(200, { account: { id: "acc", name: "Hero" } });
    if (url === `${BASE}/v1/legacy/claim/status`) return jsonResponse(404, {});
    throw new Error(`unexpected fetch ${url}`);
  });
  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
  );
  await controller.ready;
  assert.equal(document.getElementById("claim-challenge-box").hidden, false);
  document.getElementById("btn-cancel-challenge").dispatch("click");
  assert.equal(document.getElementById("claim-challenge-box").hidden, true);
  assert.equal(document.getElementById("btn-verify-claim").disabled, true);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);
  assert.match(document.getElementById("claim-step-status").textContent, /cancelled/i);
});

test("initClaimPage shows the existing claim panel with snapshots", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  const { fetch, calls } = recordingFetch((url) => {
    if (url === `${BASE}/v1/me`) return jsonResponse(200, { account: { id: "acc", name: "Hero" } });
    if (url === `${BASE}/v1/legacy/claim/status`) {
      return jsonResponse(200, {
        claim: { id: "c-1", originalName: "Legacy", legacyPlayerId: "p-1", status: "claimed" },
        snapshots: [{ name: "Hero", level: 99, className: "Sorceress", mode: "softcore" }],
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
  );
  await controller.ready;
  assert.ok(calls.some((c) => c.url === `${BASE}/v1/legacy/claim/status`));
  assert.equal(document.getElementById("claim-existing").hidden, false);
  assert.equal(document.getElementById("claim-flow").hidden, true);
  assert.equal(document.getElementById("claim-existing-name").textContent, "Legacy");
  assert.equal(document.getElementById("claim-existing-id").textContent, "p-1");
  assert.equal(document.getElementById("claim-existing-status").textContent, "claimed");
  assert.equal(document.getElementById("claim-existing-count").textContent, "1");
  const tbody = document.getElementById("claim-snapshots-body");
  assert.equal(tbody.children.length, 1);
  assert.equal(tbody.children[0].children.length, 5);
  assert.equal(tbody.children[0].children[0].textContent, "softcore");
  assert.equal(tbody.children[0].children[1].textContent, "Sorceress");
  assert.equal(tbody.children[0].children[2].textContent, "—");
  assert.equal(tbody.children[0].children[3].textContent, "—");
  assert.equal(tbody.children[0].children[4].textContent, "Lv 99");
});

test("initClaimPage renders snake_case claim status and 5-column snapshot rows", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  const { fetch } = recordingFetch((url) => {
    if (url === `${BASE}/v1/me`) return jsonResponse(200, { account: { id: "acc-1", name: "Hero" } });
    if (url === `${BASE}/v1/legacy/claim/status`) {
      return jsonResponse(200, {
        claim: {
          id: "c-2",
          original_name: "OldLegend",
          legacy_player_id: "leg-42",
          snapshot_status: "complete",
          snapshot_runs: 2,
        },
        snapshots: [
          {
            id: "s-1",
            mode: "hardcore",
            hero_class: "Paladin",
            tier: 14,
            clear_time: 185,
            hero_level: 94,
          },
          {
            id: "s-2",
            mode: "softcore",
            hero_class: "Amazon",
            tier: 8,
            clear_time: 125_000,
            hero_level: 88,
          },
        ],
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
  );
  await controller.ready;

  assert.equal(document.getElementById("claim-existing-name").textContent, "OldLegend");
  assert.equal(document.getElementById("claim-existing-id").textContent, "leg-42");
  assert.equal(document.getElementById("claim-existing-status").textContent, "complete");
  assert.equal(document.getElementById("claim-existing-count").textContent, "2");

  const tbody = document.getElementById("claim-snapshots-body");
  assert.equal(tbody.children.length, 2);
  assert.deepEqual(
    tbody.children[0].children.map((td) => td.textContent),
    ["hardcore", "Paladin", "14", "3:05", "Lv 94"],
  );
  assert.deepEqual(
    tbody.children[1].children.map((td) => td.textContent),
    ["softcore", "Amazon", "8", "2:05", "Lv 88"],
  );
});

test("initClaimPage syncs #d2s-site-auth and clears pending challenge on sign-out", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  mirror.set("session", "tok-1", true);
  await mirror.flush();
  const timers = fakeTimers();
  savePendingChallenge(
    {
      challengeId: "ch-out",
      nonce: "D2S-OUT12345",
      expiresAt: Date.now() + 300_000,
      legacyPlayerId: "p-out",
      originalName: "OutName",
      searchMode: "softcore",
    },
    storage,
  );
  const { fetch } = recordingFetch((url) => {
    if (url === `${BASE}/v1/me`) return jsonResponse(200, { account: { id: "acc-7", name: "Deckard" } });
    if (url === `${BASE}/v1/legacy/claim/status`) return jsonResponse(404, { error: "not_found" });
    if (url === `${BASE}/v1/auth/sign-out`) return jsonResponse(200, { ok: true });
    throw new Error(`unexpected fetch ${url}`);
  });
  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers,
      clipboard: { writeText: async () => {} },
    }),
  );
  await controller.ready;

  const navAuth = document.getElementById("d2s-site-auth");
  assert.equal(navAuth.textContent, "Deckard");
  assert.equal(navAuth.dataset.signedIn, "1");
  assert.equal(document.getElementById("claim-challenge-box").hidden, false);
  assert.equal(document.getElementById("btn-verify-claim").disabled, false);

  document.getElementById("btn-signout").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(navAuth.textContent, "Sign in");
  assert.equal(navAuth.dataset.signedIn, undefined);
  assert.equal(storage.getItem(PENDING_CHALLENGE_KEY), null);
  assert.equal(document.getElementById("claim-challenge-box").hidden, true);
  assert.equal(document.getElementById("btn-verify-claim").disabled, true);
  assert.equal(timers.intervals.size, 0);
});

test("initClaimPage sets #claim-banner data-kind and renders styled lookup results", async () => {
  const errDoc = fakeDocument();
  const errMirror = createMirror(fakeBackend());
  const errCtrl = initClaimPage({
    ...initDeps({
      fetch: recordingFetch(() => jsonResponse(401, { error: "unauthorized" })).fetch,
      mirror: errMirror,
      storage: fakeStorage(),
      now: () => Date.now(),
      document: errDoc,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
    hash: "#d2s-signin-error=denied",
  });
  await errCtrl.ready;
  const errBanner = errDoc.getElementById("claim-banner");
  assert.equal(errBanner.hidden, false);
  assert.equal(errBanner.dataset.kind, "error");

  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  storePendingSignIn({ verifier: "ver-ok", base: BASE }, storage);
  const { fetch } = recordingFetch((url) => {
    if (url === `${BASE}/v1/auth/handoff`) return jsonResponse(200, { session: { token: "tok-ok" } });
    if (url === `${BASE}/v1/me`) return jsonResponse(200, { account: { id: "acc-9", name: "Cain" } });
    if (url === `${BASE}/v1/legacy/claim/status`) return jsonResponse(404, { error: "not_found" });
    if (url.startsWith(`${BASE}/v1/legacy/lookup`)) {
      return jsonResponse(200, {
        rows: [
          { player: "p-1", name: "Alpha", class: "Sorceress", mode: "softcore", alreadyClaimed: false },
          { player: "p-2", name: "Beta", class: "Barbarian", mode: "hardcore", alreadyClaimed: true },
        ],
      });
    }
    if (url === `${BASE}/v1/legacy/claim/start`) {
      return jsonResponse(200, {
        challengeId: "ch-5",
        nonce: "D2S-12345678",
        expiresAt: Date.now() + 900_000,
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  const controller = initClaimPage({
    ...initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
    hash: "#d2s-signin=code-ok",
  });
  await controller.ready;

  const banner = document.getElementById("claim-banner");
  assert.equal(banner.hidden, false);
  assert.equal(banner.dataset.kind, "ok");

  document.getElementById("claim-lookup-name").value = "Alpha";
  document.getElementById("claim-lookup-form").dispatch("submit");
  await new Promise((resolve) => setTimeout(resolve, 0));

  const results = document.getElementById("claim-lookup-results");
  assert.equal(results.children.length, 2);
  assert.equal(results.children[0].className, "claim-result");
  assert.equal(results.children[0].children[0].children[0].tagName, "STRONG");
  assert.equal(results.children[0].children[0].children[0].textContent, "Alpha");
  assert.equal(results.children[0].children[0].children[1].tagName, "SPAN");
  const startBtn = results.children[0].children[1];
  assert.equal(startBtn.tagName, "BUTTON");
  assert.equal(startBtn.className, "btn");
  assert.equal(startBtn.disabled, false);
  assert.equal(startBtn.textContent, "Start claim");

  const claimedBtn = results.children[1].children[1];
  assert.equal(claimedBtn.disabled, true);
  assert.equal(claimedBtn.textContent, "Already claimed");

  startBtn.dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(banner.hidden, true);
  assert.equal(banner.dataset.kind, undefined);
  assert.match(document.getElementById("claim-step-status").textContent, /d2survivors\.lol/);
});

test("initClaimPage shows signed-out state on 401", async () => {
  const document = fakeDocument();
  const storage = fakeStorage();
  const mirror = createMirror(fakeBackend());
  mirror.set("session", "stale", true);
  await mirror.flush();
  const { fetch } = recordingFetch(() => jsonResponse(401, { error: "unauthorized" }));
  const controller = initClaimPage(
    initDeps({
      fetch,
      mirror,
      storage,
      now: () => Date.now(),
      document,
      timers: fakeTimers(),
      clipboard: { writeText: async () => {} },
    }),
  );
  await controller.ready;
  assert.equal(document.getElementById("claim-auth-signed-out").hidden, false);
  assert.equal(document.getElementById("claim-auth-signed-in").hidden, true);
  assert.equal(document.getElementById("claim-flow").hidden, true);
  assert.equal(sessionToken(mirror), null);
});

test("claim.js stays free of blocked third-party endpoints", () => {
  const source = fs.readFileSync(new URL("../shim/claim.js", import.meta.url), "utf8");
  for (const needle of ["/cdn-cgi/", "cloudflareinsights", "email-decode", "ko-fi.com"]) {
    assert.equal(source.includes(needle), false, `claim.js must not contain ${needle}`);
  }
});
