// Silent WebCrypto validator identity for replay verdicts.
//
// A non-extractable ECDSA P-256 keypair is generated once and persisted in
// IndexedDB (database/store "d2s-validator-key"). The public half is exported
// as a JWK and registered best-effort with POST /v1/replays/key. Signing uses
// the native WebCrypto ECDSA output (IEEE P1363 raw 64 bytes for P-256),
// base64url encoded.
//
// Everything is injectable (target, fetch, apiBase, online/token, build, kitId,
// indexedDB, crypto) so Node tests never need browser globals, and nothing here
// touches browser globals at import time. When SubtleCrypto or IndexedDB is
// unavailable, or any step fails, functions degrade to null instead of throwing
// (the replay verdict signature is optional on the wire).

export const DB_NAME = "d2s-validator-key";
export const STORE_NAME = "d2s-validator-key";
export const KEY_ID = "keypair";
export const DB_VERSION = 1;

const KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" };
const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" };
const B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

let activeKeyPair = null;
let dbPromises = new WeakMap();
const registrations = new Map();

/** Clear in-memory caches (tests / account switches). Does not delete IDB data. */
export function resetValidatorKeyState() {
  activeKeyPair = null;
  dbPromises = new WeakMap();
  registrations.clear();
}

function getSubtle(cryptoImpl) {
  const subtle = cryptoImpl?.subtle;
  if (!subtle || typeof subtle !== "object") return null;
  if (typeof subtle.generateKey !== "function") return null;
  if (typeof subtle.sign !== "function") return null;
  return subtle;
}

function cryptoFromDeps(deps = {}) {
  if (deps && Object.prototype.hasOwnProperty.call(deps, "crypto")) return deps.crypto ?? null;
  if (deps && Object.prototype.hasOwnProperty.call(deps, "subtle")) {
    return deps.subtle ? { subtle: deps.subtle } : null;
  }
  try {
    return globalThis.crypto ?? null;
  } catch {
    return null;
  }
}

function idbFromDeps(deps = {}) {
  if (deps && Object.prototype.hasOwnProperty.call(deps, "indexedDB")) return deps.indexedDB ?? null;
  if (deps && Object.prototype.hasOwnProperty.call(deps, "idb")) return deps.idb ?? null;
  if (deps?.target && typeof deps.target === "object" && "indexedDB" in deps.target) {
    return deps.target.indexedDB ?? null;
  }
  try {
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

function trimmedString(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function resolveStringOption(value, ...args) {
  if (typeof value === "function") {
    try {
      return trimmedString(value(...args));
    } catch {
      return null;
    }
  }
  return trimmedString(value);
}

function globalString(name) {
  try {
    return trimmedString(globalThis[name]);
  } catch {
    return null;
  }
}

function resolveTargetString(target, key) {
  try {
    return trimmedString(target?.[key]);
  } catch {
    return null;
  }
}

function resolveBuild(deps, target) {
  return resolveStringOption(deps.build) ?? resolveTargetString(target, "__d2Build") ?? globalString("__d2Build");
}

function resolveKitId(deps, target) {
  return resolveStringOption(deps.kitId) ?? resolveTargetString(target, "__d2KitId") ?? resolveTargetString(target, "__d2LockId") ?? globalString("__d2KitId") ?? globalString("__d2LockId");
}

function resolveToken(deps, target) {
  const direct = resolveStringOption(deps.token, target);
  if (direct) return direct;
  try {
    if (typeof deps.online?.token === "function") return trimmedString(deps.online.token());
  } catch {
    // Fall through to target/offline (no bearer token).
  }
  return resolveTargetString(target, "__d2Token");
}

function resolveFetch(deps, target) {
  if (typeof deps.fetch === "function") return deps.fetch;
  if (target && typeof target.fetch === "function") return target.fetch.bind(target);
  try {
    if (typeof globalThis.fetch === "function") return (...args) => globalThis.fetch(...args);
  } catch {
    // No fetch available.
  }
  return null;
}

function isKeyPair(value) {
  return Boolean(value && typeof value === "object" && value.privateKey && value.publicKey);
}

function openKeyDb(idb) {
  let pending = dbPromises.get(idb);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    let req;
    try {
      req = idb.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    if (!req || typeof req !== "object") {
      reject(new Error("indexedDB.open returned no request"));
      return;
    }
    let settled = false;
    let upgradeError = null;
    const succeed = () => {
      if (settled) return;
      settled = true;
      if (upgradeError) reject(upgradeError);
      else resolve(req.result);
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error ?? req.error ?? new Error("indexedDB open failed"));
    };
    req.onupgradeneeded = () => {
      try {
        const db = req.result;
        if (db && db.objectStoreNames && typeof db.objectStoreNames.contains === "function") {
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        }
      } catch (error) {
        upgradeError = error;
      }
    };
    req.onsuccess = () => succeed();
    req.onerror = () => fail();
    req.onblocked = () => fail(new Error("indexedDB open blocked"));
  });
  pending.catch(() => {
    if (dbPromises.get(idb) === pending) dbPromises.delete(idb);
  });
  dbPromises.set(idb, pending);
  return pending;
}

function idbResult(req) {
  return new Promise((resolve, reject) => {
    if (!req || typeof req !== "object") {
      reject(new Error("invalid indexedDB request"));
      return;
    }
    let settled = false;
    req.onsuccess = () => {
      if (settled) return;
      settled = true;
      resolve(req.result);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new Error("indexedDB request failed"));
    };
  });
}

function waitForTransaction(tx) {
  if (!tx || typeof tx !== "object") return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error ?? tx.error ?? new Error("indexedDB transaction failed"));
    };
    try {
      if (typeof tx.addEventListener === "function") {
        tx.addEventListener("complete", done);
        tx.addEventListener("abort", () => fail(tx.error));
        tx.addEventListener("error", () => fail(tx.error));
        return;
      }
      if ("oncomplete" in tx) {
        tx.oncomplete = done;
        tx.onabort = () => fail(tx.error);
        tx.onerror = () => fail(tx.error);
        return;
      }
    } catch {
      // Fall through: a minimal injected transaction has no completion event.
    }
    done();
  });
}

async function loadStoredKeyPair(idb) {
  const db = await openKeyDb(idb);
  if (
    !db ||
    !db.objectStoreNames ||
    typeof db.objectStoreNames.contains !== "function" ||
    !db.objectStoreNames.contains(STORE_NAME)
  ) {
    return null;
  }
  const tx = db.transaction(STORE_NAME, "readonly");
  const store = tx.objectStore(STORE_NAME);
  const value = await idbResult(store.get(KEY_ID));
  try {
    await waitForTransaction(tx);
  } catch {
    // The request already resolved; ignore an unusual transaction close.
  }
  return isKeyPair(value) ? { privateKey: value.privateKey, publicKey: value.publicKey } : null;
}

async function persistKeyPair(idb, pair) {
  const db = await openKeyDb(idb);
  if (
    !db ||
    !db.objectStoreNames ||
    typeof db.objectStoreNames.contains !== "function" ||
    !db.objectStoreNames.contains(STORE_NAME)
  ) {
    throw new Error("validator key store is missing");
  }
  const tx = db.transaction(STORE_NAME, "readwrite");
  const store = tx.objectStore(STORE_NAME);
  await idbResult(store.put({ privateKey: pair.privateKey, publicKey: pair.publicKey }, KEY_ID));
  await waitForTransaction(tx);
}

async function generateKeyPair(subtle) {
  let pair = await subtle.generateKey(KEY_ALGORITHM, false, ["sign", "verify"]);
  if (!isKeyPair(pair)) throw new Error("validator key generation returned no keypair");
  // Per WebCrypto the public key stays extractable even when generated with
  // extractable=false; if an implementation ties both to the flag, fall back
  // to re-importing the private half as non-extractable.
  try {
    await subtle.exportKey("jwk", pair.publicKey);
    return pair;
  } catch {
    const temp = await subtle.generateKey(KEY_ALGORITHM, true, ["sign", "verify"]);
    const [privateJwk, publicJwk] = await Promise.all([
      subtle.exportKey("jwk", temp.privateKey),
      subtle.exportKey("jwk", temp.publicKey),
    ]);
    const privateKey = await subtle.importKey("jwk", privateJwk, KEY_ALGORITHM, false, ["sign"]);
    const publicKey = await subtle.importKey("jwk", publicJwk, KEY_ALGORITHM, true, ["verify"]);
    return { privateKey, publicKey };
  }
}

async function exportPublicJwk(subtle, pair) {
  const exported = await subtle.exportKey("jwk", pair.publicKey);
  if (
    !exported ||
    exported.kty !== "EC" ||
    exported.crv !== "P-256" ||
    typeof exported.x !== "string" ||
    typeof exported.y !== "string"
  ) {
    throw new Error("unexpected validator public JWK");
  }
  const jwk = { kty: exported.kty, crv: exported.crv, x: exported.x, y: exported.y };
  if (Array.isArray(exported.key_ops)) jwk.key_ops = [...exported.key_ops];
  if (exported.ext !== undefined) jwk.ext = exported.ext;
  return jwk;
}

function base64url(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64URL_ALPHABET[b0 >> 2];
    out += B64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (has1) out += B64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)];
    if (has2) out += B64URL_ALPHABET[b2 & 0x3f];
  }
  return out;
}

function derToP1363(bytes) {
  let i = 0;
  if (bytes.length < 8 || bytes[i++] !== 0x30) return null;
  let seqLen = bytes[i++];
  if (seqLen & 0x80) {
    const count = seqLen & 0x7f;
    if (!count || i + count > bytes.length) return null;
    seqLen = 0;
    for (let n = 0; n < count; n++) seqLen = (seqLen << 8) | bytes[i++];
  }
  if (i + seqLen > bytes.length) return null;
  const readInt = () => {
    if (bytes[i++] !== 0x02) return null;
    let len = bytes[i++];
    if (len & 0x80) {
      const count = len & 0x7f;
      if (!count || i + count > bytes.length) return null;
      len = 0;
      for (let n = 0; n < count; n++) len = (len << 8) | bytes[i++];
    }
    if (!len || i + len > bytes.length) return null;
    let part = bytes.slice(i, i + len);
    i += len;
    while (part.length > 1 && part[0] === 0) part = part.slice(1);
    if (part.length > 32) return null;
    const out = new Uint8Array(32);
    out.set(part, 32 - part.length);
    return out;
  };
  const r = readInt();
  if (!r) return null;
  const s = readInt();
  if (!s) return null;
  const out = new Uint8Array(64);
  out.set(r, 0);
  out.set(s, 32);
  return out;
}

function toP1363(bytes) {
  if (bytes.length === 64) return bytes;
  if (bytes.length > 8 && bytes[0] === 0x30) return derToP1363(bytes);
  return null;
}

/**
 * Sign `text` with a validator keypair and return a base64url IEEE P1363
 * 64-byte signature, or null when key material / SubtleCrypto is unavailable.
 *
 * @param {string} text
 * @param {{privateKey?: CryptoKey, publicKey?: CryptoKey}|{keyPair?: object}|CryptoKey} [keyPair]
 * @param {{crypto?: Crypto, subtle?: SubtleCrypto}} [deps]
 */
export async function signPayload(text, keyPair = activeKeyPair, deps = {}) {
  try {
    const cryptoImpl = cryptoFromDeps(deps ?? {});
    const subtle = getSubtle(cryptoImpl);
    if (!subtle || typeof subtle.sign !== "function") return null;
    const pair = keyPair?.keyPair && keyPair.keyPair.privateKey ? keyPair.keyPair : keyPair;
    const privateKey = pair?.privateKey ?? (pair && pair.type === "private" ? pair : null);
    if (!privateKey) return null;
    const data = new TextEncoder().encode(String(text ?? ""));
    const signature = await subtle.sign(SIGN_ALGORITHM, privateKey, data);
    if (!signature) return null;
    const raw = toP1363(new Uint8Array(signature));
    if (!raw || raw.length !== 64) return null;
    return base64url(raw);
  } catch {
    return null;
  }
}

async function registerPublicJwk({ jwk, apiBase, fetchImpl, headers, turnstile }) {
  const body = { jwk };
  const token = trimmedString(turnstile);
  if (token) body.turnstile = token;
  const response = await fetchImpl(`${apiBase}/v1/replays/key`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response && typeof response.text === "function") {
    try {
      await response.text();
    } catch {
      // Body drain is best-effort.
    }
  }
  return Boolean(
    response &&
      response.ok !== false &&
      !(typeof response.status === "number" && response.status >= 400),
  );
}

/**
 * Load (or create and persist) the browser's validator keypair, then register
 * its public JWK once per session best-effort.
 *
 * @param {{
 *   target?: object, fetch?: Function, apiBase?: string, online?: object,
 *   token?: string, build?: string, kitId?: string,
 *   indexedDB?: IDBFactory|null, crypto?: Crypto|null, subtle?: SubtleCrypto|null,
 *   register?: boolean, turnstile?: string
 * }} [deps]
 * @returns {Promise<{
 *   keyPair: {privateKey: CryptoKey, publicKey: CryptoKey},
 *   privateKey: CryptoKey, publicKey: CryptoKey, jwk: object,
 *   registered: boolean, signPayload: (text: string) => Promise<string|null>
 * } | null>}
 */
export async function ensureValidatorKey(deps = {}) {
  try {
    const cryptoImpl = cryptoFromDeps(deps);
    const subtle = getSubtle(cryptoImpl);
    if (!subtle) return null;
    const idb = idbFromDeps(deps);
    if (!idb || typeof idb.open !== "function") return null;

    let keyPair = null;
    try {
      keyPair = await loadStoredKeyPair(idb);
    } catch {
      // IndexedDB itself is unusable (open/read failed): degrade gracefully.
      return null;
    }
    if (!keyPair) {
      try {
        keyPair = await generateKeyPair(subtle);
      } catch {
        return null;
      }
      if (!keyPair) return null;
      try {
        await persistKeyPair(idb, keyPair);
      } catch {
        // Persisting failed (e.g. private browsing quota); keep the ephemeral
        // pair for this page session so verdicts can still be signed.
      }
    }

    let jwk;
    try {
      jwk = await exportPublicJwk(subtle, keyPair);
    } catch {
      return null;
    }
    activeKeyPair = keyPair;

    const target = deps.target ?? null;
    const apiBase = String(deps.apiBase ?? resolveTargetString(target, "__d2ApiBase") ?? "").replace(/\/+$/, "");
    const headers = {};
    const token = resolveToken(deps, target);
    if (token) headers.authorization = `Bearer ${token}`;
    const build = resolveBuild(deps, target);
    if (build) headers["x-d2s-build"] = build;
    const kitId = resolveKitId(deps, target);
    if (kitId) headers["x-d2s-kit"] = kitId;

    const fetchImpl = resolveFetch(deps, target);
    const regKey = `${apiBase}\n${token ?? ""}\n${jwk.x}\n${jwk.y}`;
    let registered = false;
    if (deps.register !== false && fetchImpl) {
      let pending = registrations.get(regKey);
      if (!pending) {
        pending = registerPublicJwk({
          jwk,
          apiBase,
          fetchImpl,
          headers,
          turnstile: deps.turnstile,
        })
          .then((ok) => {
            if (!ok) registrations.delete(regKey);
            return ok;
          })
          .catch(() => {
            registrations.delete(regKey);
            return false;
          });
        registrations.set(regKey, pending);
      }
      registered = await pending;
    }

    const sign = (text) => signPayload(text, keyPair, { crypto: cryptoImpl });
    return {
      keyPair,
      privateKey: keyPair.privateKey,
      publicKey: keyPair.publicKey,
      jwk,
      registered,
      signPayload: sign,
    };
  } catch {
    return null;
  }
}
