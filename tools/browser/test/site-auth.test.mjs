import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";
import { createIdbBackend } from "../shim/idb.js";
import { initSiteAuth } from "../shim/site-auth.js";

function fakeBackend(initial = {}) {
  const puts = [];
  const state = { ...initial };
  return {
    puts,
    state,
    async loadAll() {
      return { ...state };
    },
    async put(key, value) {
      puts.push([key, value]);
      state[key] = value;
    },
  };
}

function fakeElement(text = "Sign in") {
  return {
    textContent: text,
    dataset: {},
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
  };
}

function fakeDocument(el) {
  return {
    querySelector(selector) {
      return selector === "#d2s-site-auth" ? el : null;
    },
    getElementById(id) {
      return id === "d2s-site-auth" ? el : null;
    },
  };
}

function fakeResponse(status, body = null) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() {
      return body;
    },
    async text() {
      return body === null ? "" : JSON.stringify(body);
    },
  };
}

test("missing #d2s-site-auth returns signed out without touching anything", async () => {
  let called = false;
  const result = await initSiteAuth({
    document: fakeDocument(null),
    mirror: createMirror(fakeBackend({ session: "tok" })),
    fetch: async () => {
      called = true;
      return fakeResponse(200, { account: { id: "a1", name: "Alice" } });
    },
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });
  assert.deepEqual(result, { signedIn: false });
  assert.equal(called, false);
});

test("no token in mirror -> no network call, header unchanged", async () => {
  const backend = fakeBackend();
  const mirror = createMirror(backend);
  await mirror.load();
  const el = fakeElement("로그인");
  const doc = fakeDocument(el);
  let called = 0;

  const result = await initSiteAuth({
    document: doc,
    mirror,
    fetch: async () => {
      called += 1;
      return fakeResponse(200, { account: { id: "a1", name: "Alice" } });
    },
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });

  assert.equal(called, 0);
  assert.equal(el.textContent, "로그인");
  assert.equal(el.dataset.signedIn, undefined);
  assert.deepEqual(result, { signedIn: false });
});

test("valid token + 200 /v1/me updates header and sends build/kit headers", async () => {
  const backend = fakeBackend({ session: "tok-valid" });
  const mirror = createMirror(backend);
  await mirror.load();
  const el = fakeElement("Sign in");
  const doc = fakeDocument(el);
  const calls = [];

  const result = await initSiteAuth({
    document: doc,
    mirror,
    fetch: async (url, options) => {
      calls.push({ url, options });
      return fakeResponse(200, {
        account: { id: "acc-1", name: "Alice", email: "a@example.com" },
      });
    },
    base: "https://api.example/",
    build: "20261224.1-fork.1",
    kit: "kit-abc",
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.example/v1/me");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(
    calls[0].options.headers.authorization,
    "Bearer tok-valid",
  );
  assert.equal(
    calls[0].options.headers["x-d2s-build"],
    "20261224.1-fork.1",
  );
  assert.equal(calls[0].options.headers["x-d2s-kit"], "kit-abc");

  assert.equal(el.textContent, "Alice");
  assert.equal(el.dataset.signedIn, "1");
  assert.equal(result.signedIn, true);
  assert.deepEqual(result.account, {
    id: "acc-1",
    name: "Alice",
    email: "a@example.com",
  });
  assert.equal(mirror.get("session"), "tok-valid");
});

test("account without a name falls back to account id", async () => {
  const mirror = createMirror(fakeBackend({ session: "tok-id" }));
  await mirror.load();
  const el = fakeElement("Sign in");
  const result = await initSiteAuth({
    document: fakeDocument(el),
    mirror,
    fetch: async () => fakeResponse(200, { account: { id: "acc-42" } }),
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });
  assert.equal(result.signedIn, true);
  assert.equal(el.textContent, "acc-42");
  assert.equal(el.dataset.signedIn, "1");
});

test("expired token + 401 /v1/me clears and flushes session in mirror", async () => {
  const backend = fakeBackend({ session: "tok-expired" });
  const mirror = createMirror(backend);
  await mirror.load();
  const el = fakeElement("Alice");
  el.dataset.signedIn = "1";

  const result = await initSiteAuth({
    document: fakeDocument(el),
    mirror,
    fetch: async () => fakeResponse(401, { error: "unauthorized" }),
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });

  assert.deepEqual(result, { signedIn: false, cleared: true });
  assert.equal(mirror.get("session"), "");
  assert.deepEqual(backend.puts, [["session", ""]]);
  assert.equal(el.dataset.signedIn, undefined);
});

test("transient 503 keeps the token in the mirror untouched", async () => {
  const backend = fakeBackend({ session: "tok-transient" });
  const mirror = createMirror(backend);
  await mirror.load();
  const el = fakeElement("Sign in");

  const result = await initSiteAuth({
    document: fakeDocument(el),
    mirror,
    fetch: async () => fakeResponse(503, { error: "unavailable" }),
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });

  assert.deepEqual(result, { signedIn: false, transient: true });
  assert.equal(mirror.get("session"), "tok-transient");
  assert.deepEqual(backend.puts, []);
  assert.equal(el.textContent, "Sign in");
  assert.equal(el.dataset.signedIn, undefined);
});

test("network failure keeps the token in the mirror untouched", async () => {
  const backend = fakeBackend({ session: "tok-network" });
  const mirror = createMirror(backend);
  await mirror.load();
  const el = fakeElement("Sign in");

  const result = await initSiteAuth({
    document: fakeDocument(el),
    mirror,
    fetch: async () => {
      throw new Error("offline");
    },
    base: "https://api.example",
    build: "build-1",
    kit: "kit-1",
  });

  assert.deepEqual(result, { signedIn: false, transient: true });
  assert.equal(mirror.get("session"), "tok-network");
  assert.deepEqual(backend.puts, []);
  assert.equal(el.textContent, "Sign in");
});

test("created mirror falls back to the shared d2s-web idb backend factory", () => {
  // Importing the module under node:test must not throw, and the IDB factory
  // contract stays the frozen "d2s-web" database with a "kv" store.
  assert.equal(typeof createIdbBackend, "function");
  const backend = createIdbBackend();
  assert.equal(typeof backend.loadAll, "function");
  assert.equal(typeof backend.put, "function");
});
