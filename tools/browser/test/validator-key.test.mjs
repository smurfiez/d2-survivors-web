import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createPublicKey, verify } from "node:crypto";
import {
  DB_NAME,
  STORE_NAME,
  KEY_ID,
  ensureValidatorKey,
  signPayload,
  resetValidatorKeyState,
} from "../shim/validator-key.js";
import { initShim } from "../shim/index.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

// Minimal standards-shaped IndexedDB fake (open/upgrade/transaction/get/put)
// with structured cloning so CryptoKeyPair persistence is exercised for real.
function makeFakeIndexedDB() {
  const databases = new Map();

  function makeRequest() {
    return {
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null,
      result: undefined,
      error: null,
    };
  }

  function makeDatabase(name, version) {
    const stores = new Map();
    const db = {
      name,
      version,
      stores,
      objectStoreNames: {
        contains(storeName) {
          return stores.has(storeName);
        },
      },
      createObjectStore(storeName) {
        if (!stores.has(storeName)) stores.set(storeName, new Map());
        return {};
      },
      transaction(storeName) {
        if (!stores.has(storeName)) throw new Error(`missing object store ${storeName}`);
        const data = stores.get(storeName);
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          error: null,
          objectStore(requested) {
            if (requested !== storeName) throw new Error("unexpected object store");
            return {
              get(key) {
                const req = makeRequest();
                queueMicrotask(() => {
                  req.result = data.has(key) ? structuredClone(data.get(key)) : undefined;
                  req.onsuccess?.({ target: req });
                });
                return req;
              },
              put(value, key) {
                const req = makeRequest();
                queueMicrotask(() => {
                  data.set(key, structuredClone(value));
                  req.result = key;
                  req.onsuccess?.({ target: req });
                });
                return req;
              },
            };
          },
        };
        setTimeout(() => tx.oncomplete?.({ target: tx }), 0);
        return tx;
      },
      close() {},
    };
    return db;
  }

  return {
    _databases: databases,
    open(name, version = 1) {
      const req = makeRequest();
      queueMicrotask(() => {
        let entry = databases.get(name);
        const fresh = !entry;
        if (!entry) {
          entry = { db: makeDatabase(name, version) };
          databases.set(name, entry);
        }
        req.result = entry.db;
        if (fresh) {
          try {
            req.onupgradeneeded?.({ target: req });
          } catch (error) {
            req.error = error;
            req.onerror?.({ target: req });
            return;
          }
        }
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };
}

test("ensureValidatorKey creates a non-extractable P-256 key, persists it and registers its public JWK once", async () => {
  resetValidatorKeyState();
  const idb = makeFakeIndexedDB();
  const requests = [];
  const fakeFetch = async (url, init = {}) => {
    requests.push({ url, init });
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
  };
  const target = { __d2Build: "b1", __d2KitId: "kit-1", __d2ApiBase: "https://api.example" };
  const online = { token: () => "tok-123" };

  const key = await ensureValidatorKey({
    target,
    fetch: fakeFetch,
    online,
    indexedDB: idb,
    crypto: webcrypto,
  });
  assert.ok(key);
  assert.equal(key.jwk.kty, "EC");
  assert.equal(key.jwk.crv, "P-256");
  assert.equal(typeof key.jwk.x, "string");
  assert.equal(typeof key.jwk.y, "string");
  assert.equal("d" in key.jwk, false);
  assert.equal(key.privateKey.extractable, false);
  assert.equal(key.publicKey.extractable, true);
  assert.equal(key.registered, true);
  await assert.rejects(() => webcrypto.subtle.exportKey("jwk", key.privateKey));

  // Keypair persisted in the named database/store.
  const storedDb = idb._databases.get(DB_NAME);
  assert.ok(storedDb);
  const db = storedDb.db;
  assert.equal(db.objectStoreNames.contains(STORE_NAME), true);
  const stored = db.stores.get(STORE_NAME).get(KEY_ID);
  assert.ok(stored);
  assert.ok(stored.privateKey && stored.publicKey);
  assert.equal(stored.privateKey.extractable, false);

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.example/v1/replays/key");
  assert.equal(requests[0].init.method, "POST");
  assert.equal(requests[0].init.headers.authorization, "Bearer tok-123");
  assert.equal(requests[0].init.headers["x-d2s-build"], "b1");
  assert.equal(requests[0].init.headers["x-d2s-kit"], "kit-1");
  assert.equal(requests[0].init.headers["content-type"], "application/json");
  const body = JSON.parse(requests[0].init.body);
  assert.deepEqual(body.jwk, key.jwk);

  // A second call reuses the stored key and does not repost the JWK.
  const again = await ensureValidatorKey({
    target,
    fetch: fakeFetch,
    online,
    indexedDB: idb,
    crypto: webcrypto,
  });
  assert.ok(again);
  assert.equal(again.jwk.x, key.jwk.x);
  assert.equal(again.jwk.y, key.jwk.y);
  assert.equal(requests.length, 1);

  // A fresh module state (page reload) loads the same key from IndexedDB.
  resetValidatorKeyState();
  const reloaded = await ensureValidatorKey({
    target,
    fetch: fakeFetch,
    online,
    indexedDB: idb,
    crypto: webcrypto,
  });
  assert.ok(reloaded);
  assert.equal(reloaded.jwk.x, key.jwk.x);
  assert.equal(reloaded.jwk.y, key.jwk.y);
  assert.equal(requests.length, 2);
});

test("signPayload returns a base64url IEEE P1363 signature verifiable with node crypto", async () => {
  resetValidatorKeyState();
  const idb = makeFakeIndexedDB();
  const requests = [];
  const fakeFetch = async (url, init) => {
    requests.push({ url, init });
    return { ok: true, status: 200, text: async () => "{}" };
  };
  const key = await ensureValidatorKey({
    fetch: fakeFetch,
    apiBase: "https://api.example/",
    token: "t",
    turnstile: "ts-token",
    indexedDB: idb,
    crypto: webcrypto,
  });
  assert.ok(key);
  assert.equal(requests[0].url, "https://api.example/v1/replays/key");
  assert.equal(requests[0].init.headers.authorization, "Bearer t");
  assert.equal("x-d2s-build" in requests[0].init.headers, false);
  assert.equal("x-d2s-kit" in requests[0].init.headers, false);
  assert.equal(JSON.parse(requests[0].init.body).turnstile, "ts-token");

  const text = "lease-1|jobhash|nonce|proof";
  const sig = await key.signPayload(text);
  assert.equal(typeof sig, "string");
  assert.equal(/^[A-Za-z0-9_-]+$/.test(sig), true);
  assert.equal(sig.includes("="), false);
  const sigBytes = Buffer.from(sig, "base64url");
  assert.equal(sigBytes.length, 64);

  const publicKey = createPublicKey({ key: key.jwk, format: "jwk" });
  assert.equal(
    verify(
      "sha256",
      Buffer.from(text, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sigBytes,
    ),
    true,
  );
  assert.equal(
    verify(
      "sha256",
      Buffer.from(`${text}-tampered`, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sigBytes,
    ),
    false,
  );

  // Standalone helper accepts the active key, the ensure result, or a raw keypair.
  const sig2 = await signPayload(text);
  assert.equal(Buffer.from(sig2, "base64url").length, 64);
  const sig3 = await signPayload(text, key.keyPair, { crypto: webcrypto });
  assert.equal(Buffer.from(sig3, "base64url").length, 64);
  assert.equal(
    verify(
      "sha256",
      Buffer.from(text, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(sig3, "base64url"),
    ),
    true,
  );
});

test("gracefully returns null when SubtleCrypto or IndexedDB is unavailable or broken", async () => {
  resetValidatorKeyState();
  const idb = makeFakeIndexedDB();

  assert.equal(await ensureValidatorKey({ indexedDB: idb, crypto: null }), null);
  assert.equal(await ensureValidatorKey({ indexedDB: idb, crypto: {} }), null);
  assert.equal(await ensureValidatorKey({ indexedDB: idb, crypto: { subtle: {} } }), null);
  assert.equal(await ensureValidatorKey({ indexedDB: null, crypto: webcrypto }), null);
  assert.equal(
    await ensureValidatorKey({
      indexedDB: {
        open() {
          throw new Error("blocked");
        },
      },
      crypto: webcrypto,
    }),
    null,
  );
  assert.equal(await signPayload("hello", null, { crypto: webcrypto }), null);
  assert.equal(await signPayload("hello"), null);
});

test("registration is best-effort: a failed POST still leaves a usable signing key", async () => {
  resetValidatorKeyState();
  const idb = makeFakeIndexedDB();
  const key = await ensureValidatorKey({
    indexedDB: idb,
    crypto: webcrypto,
    apiBase: "https://api.example",
    fetch: async () => {
      throw new Error("offline");
    },
  });
  assert.ok(key);
  assert.equal(key.registered, false);
  const sig = await key.signPayload("still-signs");
  assert.equal(Buffer.from(sig, "base64url").length, 64);
});

test("signed-in initShim registers the validator key automatically and signs verdicts", async () => {
  resetValidatorKeyState();
  const idb = makeFakeIndexedDB();
  const fetchCalls = [];
  const jsonResponse = (value) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(value),
  });
  const fakeFetch = async (url, init = {}) => {
    fetchCalls.push({ url, init });
    if (url.endsWith("/v1/replays/key")) return jsonResponse({ ok: true });
    if (url.endsWith("/v1/replays/lease")) {
      return jsonResponse({
        lease: "L1",
        nonce: "a".repeat(64),
        jobHash: "b".repeat(64),
        job: { id: "L1" },
        due: 1e9,
      });
    }
    if (url.includes("/v1/replays/kit/")) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(1),
        text: async () => "",
      };
    }
    return jsonResponse({ ok: true, again: 5 });
  };
  const active = { build: "b1", manifestHash: "h1", gen: "g-1", at: 1 };
  const state = {
    files: new Map([["d2/active.json", new TextEncoder().encode(JSON.stringify(active))]]),
    dirs: new Set(["", "d2"]),
  };
  let handlers = null;
  const target = {
    __d2Build: "b1",
    __d2KitId: "kit-9",
    __d2ApiBase: "https://api.example",
    indexedDB: idb,
    matchMedia: () => ({ matches: false }),
    location: { search: "", origin: "http://127.0.0.1:5299", assign() {} },
    document: {},
    navigator: {
      language: "en-US",
      languages: ["en-US"],
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
    performance: { memory: { usedJSHeapSize: 1 } },
  };
  const backend = {
    async loadAll() {
      return { session: "tok-9" };
    },
    async put() {},
  };
  const ok = await initShim({
    root: fakeDirHandle(state),
    target,
    backend,
    replay: {
      fetch: fakeFetch,
      spawn(h) {
        handlers = h;
        return { postMessage() {}, terminate() {} };
      },
      gate: { ok: () => true },
      now: () => 0,
      timers: { set: () => 1, clear() {} },
      log: () => {},
    },
  });
  assert.equal(ok, true);

  let keyCall;
  for (let i = 0; i < 100; i++) {
    keyCall = fetchCalls.find((call) => call.url.endsWith("/v1/replays/key"));
    if (keyCall) break;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.ok(keyCall, "validator key registered automatically");
  assert.equal(keyCall.init.headers.authorization, "Bearer tok-9");
  assert.equal(keyCall.init.headers["x-d2s-build"], "b1");
  assert.equal(keyCall.init.headers["x-d2s-kit"], "kit-9");
  const jwk = JSON.parse(keyCall.init.body).jwk;
  assert.equal(jwk.kty, "EC");
  assert.equal(jwk.crv, "P-256");

  target.d2app.replays({
    on: true,
    free: true,
    server: "https://api.example",
    build: "b1",
    frameP95: 16,
  });
  for (let i = 0; i < 100 && !handlers; i++) await new Promise((resolve) => setTimeout(resolve, 1));
  assert.ok(handlers);
  handlers.onMessage({ type: "verdict", verdict: { ticks: 30 } });

  let verdictCall;
  for (let i = 0; i < 100; i++) {
    verdictCall = fetchCalls.find((call) => call.url.endsWith("/v1/replays/lease/L1"));
    if (verdictCall) break;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.ok(verdictCall);
  const body = JSON.parse(verdictCall.init.body);
  assert.equal(body.status, "ok");
  assert.equal(body.leaseId, "L1");
  assert.equal(body.engineFamily, "chromium");
  const message = `L1|${body.jobHash}|${"a".repeat(64)}|${body.proof}`;
  assert.equal(
    verify(
      "sha256",
      Buffer.from(message, "utf8"),
      { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" },
      Buffer.from(body.sig, "base64url"),
    ),
    true,
  );
});
