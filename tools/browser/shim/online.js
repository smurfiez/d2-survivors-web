// Online session, browser sign-in and the d2s web sign-in contract.
//
// Browser port of main.cjs's `app:online` / `app:online-sign-in`:
// - `createOnline(deps)` answers the `AppDeps.online` calls from the game
//   (`request`, `signIn`, `cancel`) and exposes `token()` for callers that need
//   the stored bearer token (attestation, replay transport).
// - Sign-in leaves the game for the private server's OAuth flow
//   (`GET /auth/<provider>/start?to=<page>&app=<challenge>`) and comes back to
//   `/shim/signin.html#d2s-signin=<code>`, which exchanges the code + PKCE
//   verifier at `POST /v1/auth/handoff` and stores the bearer token in the
//   storage mirror under the `session` key (raw token string; a JSON
//   `{ token }` value is also accepted on read).

import { createRunBridge } from "./ws-run-adapter.js?v=2";

export const SIGNIN_VERIFIER_KEY = "d2s:online-verifier";
export const SIGNIN_BASE_KEY = "d2s:online-base";

const SESSION_KEY = "session";
const MAX_BODY_CHARS = 4_000_000;
const RUN_START_PATH_RE = /^\/v1\/run\/(?:(?:softcore|hardcore)\/start|start|begin)$/;
const BUILD_MISMATCH_ERRORS = new Set([
  "build_old",
  "build_mismatch",
  "update_required",
  "stale_build",
]);
// Auth answers that carry a fresh bearer session ({ session: { token } }). The
// game's own browser sign-in talks to the bridge (`d2app.online`), so the
// bridge must keep the token like the stock transport does.
const TOKEN_PATHS = new Set(["/v1/auth/email/verify", "/v1/auth/handoff", "/v1/auth/live"]);

function normalizeBase(base) {
  return String(base ?? "").replace(/\/+$/, "");
}

/**
 * The fork build identity for online requests: an explicitly injected build
 * wins over the global `__d2Build` stamped by serve/build-web; the game's
 * stock `site_R()` argument is only a last-resort fallback. The private server
 * accepts only the fork build (`...-fork.N` / `dev`) in `x-d2s-build`.
 */
function resolveForkBuild(injected) {
  if (typeof injected === "string" && injected.trim()) return injected.trim();
  if (typeof injected === "function") {
    try {
      const value = injected();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch {
      // Fall through to the global/fallback build.
    }
  }
  try {
    const globalBuild = globalThis.__d2Build;
    if (typeof globalBuild === "string" && globalBuild.trim()) return globalBuild.trim();
  } catch {
    // No global build available.
  }
  return null;
}

/**
 * The replay-kit identity for anti-cheat request headers (`x-d2s-kit`): an
 * explicitly injected kit id wins over the global `__d2KitId` stamped by
 * build-web from kit.lock.json. Returns a trimmed non-empty string or null.
 */
function resolveKitId(injected) {
  if (typeof injected === "string" && injected.trim()) return injected.trim();
  if (typeof injected === "function") {
    try {
      const value = injected();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch {
      // Fall through to the global kit id.
    }
  }
  try {
    const globalKit = globalThis.__d2KitId ?? globalThis.__d2LockId;
    if (typeof globalKit === "string" && globalKit.trim()) return globalKit.trim();
  } catch {
    // No global kit id available.
  }
  return null;
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 32 random bytes as base64url (the PKCE verifier). */
export function createVerifier() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return base64url(bytes);
}

/** SHA-256 of the verifier, base64url (the PKCE challenge the server stores). */
export async function challenge(verifier) {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64url(new Uint8Array(digest));
}

/**
 * Reads the d2s sign-in result fragment:
 * `#d2s-signin=<code>` -> `{ code }`, `#d2s-signin-error=<error>` -> `{ error }`,
 * anything else -> null.
 */
export function parseSignInHash(hash = globalThis.location?.hash ?? "") {
  if (typeof hash !== "string" || !hash) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const error = params.get("d2s-signin-error");
  if (error) return { error };
  const code = params.get("d2s-signin");
  if (code) return { code };
  return null;
}

/** Online build check only: offline play ignores builds and never calls this. */
export function onlineBuildState(clientBuild, serverBuild) {
  if (serverBuild === null || serverBuild === undefined) return "ok";
  return clientBuild === serverBuild ? "ok" : "mismatch";
}

/** POSTs the one-time code and its verifier to the d2s handoff and returns the bearer token. */
export async function exchangeCode({
  fetch: fetchImpl = (...args) => globalThis.fetch(...args),
  base,
  code,
  verifier,
  build,
  kit,
}) {
  const requestBuild = resolveForkBuild(build);
  const requestKit = resolveKitId(kit);
  const headers = { "content-type": "application/json" };
  if (requestBuild) headers["x-d2s-build"] = requestBuild;
  if (requestKit) headers["x-d2s-kit"] = requestKit;
  const response = await fetchImpl(`${normalizeBase(base)}/v1/auth/handoff`, {
    method: "POST",
    headers,
    body: JSON.stringify({ code, verifier, session: "bearer" }),
  });
  let text = "";
  try {
    text = await response.text();
  } catch {
    text = "";
  }
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error =
      typeof body?.error === "string" && body.error
        ? body.error
        : `handoff_${response.status}`;
    throw new Error(error);
  }
  const token = body?.session?.token;
  if (typeof token !== "string" || !token) {
    throw new Error(typeof body?.error === "string" && body.error ? body.error : "handoff_failed");
  }
  return { token };
}

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/** Remembers the pending PKCE verifier (and server base) for the return page. */
export function storePendingSignIn({ verifier, base }, storage) {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(SIGNIN_VERIFIER_KEY, verifier);
    store.setItem(SIGNIN_BASE_KEY, base ?? "");
    return true;
  } catch {
    return false;
  }
}

/** Reads and clears the pending verifier and base; null when none is stored. */
export function takePendingSignIn(storage) {
  const store = resolveStorage(storage);
  if (!store) return null;
  let verifier = null;
  let base = "";
  try {
    verifier = store.getItem(SIGNIN_VERIFIER_KEY);
    base = store.getItem(SIGNIN_BASE_KEY) ?? "";
    store.removeItem(SIGNIN_VERIFIER_KEY);
    store.removeItem(SIGNIN_BASE_KEY);
  } catch {
    return null;
  }
  if (!verifier) return null;
  return { verifier, base };
}

/** Drops the pending verifier and base (cancel or failed return). */
export function clearPendingSignIn(storage) {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(SIGNIN_VERIFIER_KEY);
    store.removeItem(SIGNIN_BASE_KEY);
  } catch {}
}

/** The stored bearer token from the storage mirror, or null when signed out. */
export function sessionToken(mirror) {
  let raw;
  try {
    raw = mirror?.get?.(SESSION_KEY);
  } catch {
    return null;
  }
  if (typeof raw !== "string" || raw === "") return null;
  if (raw[0] === "{") {
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed?.token === "string" && parsed.token ? parsed.token : null;
    } catch {
      return null;
    }
  }
  return raw;
}

function clearSession(mirror) {
  try {
    mirror?.set?.(SESSION_KEY, "", true);
  } catch {}
}

/**
 * Browser `AppDeps.online`: `request`, `signIn`, `cancel` (+ `token()`).
 * `deps.mirror` is the synchronous storage mirror (Task 5); `fetch`,
 * `location` and `sessionStorage` default to the globals and can be injected
 * for tests.
 */
export function createOnline(deps = {}) {
  const { mirror } = deps;
  const fetchImpl = (...args) =>
    deps.fetch ? deps.fetch(...args) : globalThis.fetch(...args);
  const getLocation = () => deps.location ?? globalThis.location;
  const getStorage = () => resolveStorage(deps.sessionStorage);
  let pending = null;
  const runBridge = createRunBridge({
    getWsRun: () => {
      const supplied = typeof deps.wsRun === "function" ? deps.wsRun() : deps.wsRun;
      if (supplied) return supplied;
      const app = deps.target?.d2app ?? (typeof globalThis !== "undefined" ? globalThis.d2app : null);
      return app?.wsRun ?? null;
    },
  });

  function responseSignalsBuildMismatch(statusCode, parsedBody) {
    if (statusCode === 426) return true;
    const error = parsedBody && typeof parsedBody === "object" ? parsedBody.error : null;
    return typeof error === "string" && BUILD_MISMATCH_ERRORS.has(error);
  }

  async function request(base, build, method, path, body) {
    const url = `${normalizeBase(base)}${path}`;
    const token = sessionToken(mirror);
    let payload =
      body === undefined || body === null
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body);
    if (path === "/v1/auth/handoff" && typeof payload === "string") {
      try {
        const parsed = JSON.parse(payload);
        if (
          parsed &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          !("session" in parsed)
        ) {
          payload = JSON.stringify({ ...parsed, session: "bearer" });
        }
      } catch {
        // Non-JSON handoff bodies are left untouched.
      }
    }
    const requestBuild = resolveForkBuild(deps.build) ?? build;
    const isRunStart = typeof path === "string" && RUN_START_PATH_RE.test(path);
    if (isRunStart && typeof deps.checkBuildMatch === "function") {
      let check = null;
      try {
        check = await deps.checkBuildMatch();
      } catch {
        check = null;
      }
      if (check?.mismatch) {
        const served = check.served ?? null;
        if (typeof deps.onBuildMismatch === "function") {
          try {
            await deps.onBuildMismatch(served);
          } catch {
            // The mismatch still blocks the run.
          }
        }
        const buildId = served && typeof served.build === "string" ? served.build : null;
        return {
          status: 426,
          body: JSON.stringify({ error: "build_mismatch", build: buildId }),
        };
      }
    }
    if (typeof path === "string" && path.startsWith("/v1/run/")) {
      try {
        const wsRun = typeof deps.wsRun === "function" ? deps.wsRun() : (deps.wsRun ?? (typeof globalThis !== "undefined" ? globalThis.d2app?.wsRun : null));
        if (wsRun) {
          const answer = await runBridge.call({ wsRun, method, path, body: payload, build: requestBuild });
          if (answer) {
            if (
              typeof path === "string" &&
              path.startsWith("/v1/") &&
              typeof deps.onBuildMismatch === "function" &&
              responseSignalsBuildMismatch(answer.status, answer.body)
            ) {
              try {
                await deps.onBuildMismatch();
              } catch {
                // Signalling the mismatch is best-effort.
              }
            }
            return {
              status: answer.status,
              body: answer.body === null || answer.body === undefined ? null : JSON.stringify(answer.body),
            };
          }
        }
      } catch { /* fall through to HTTP */ }
    }
    const requestKit = resolveKitId(deps.kit);
    const headers = { "x-d2s-build": requestBuild };
    if (requestKit) headers["x-d2s-kit"] = requestKit;
    if (payload !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;

    let response;
    try {
      response = await fetchImpl(url, {
        method,
        credentials: "include",
        headers,
        ...(payload !== undefined && { body: payload }),
      });
    } catch {
      if (path === "/v1/auth/sign-out") clearSession(mirror);
      return { status: null, body: null };
    }

    let text = "";
    try {
      text = await response.text();
    } catch {
      text = "";
    }
    if (response.ok && TOKEN_PATHS.has(path) && text) {
      try {
        const parsed = JSON.parse(text);
        const issued = parsed?.session?.token;
        if (typeof issued === "string" && issued) {
          mirror?.set?.("session", issued, true);
          delete parsed.session.token;
          text = JSON.stringify(parsed);
        }
      } catch {
        // Not JSON; leave the body untouched.
      }
    }
    if (
      response.status === 401 ||
      path === "/v1/auth/sign-out" ||
      (method === "DELETE" && path === "/v1/me" && response.ok)
    ) {
      clearSession(mirror);
    }
    const actionsMatch =
      method === "POST" && typeof path === "string"
        ? /^\/v1\/save\/(softcore|hardcore)\/actions$/.exec(path)
        : null;
    if (actionsMatch && text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.version !== null && parsed.version !== "" && Number.isFinite(Number(parsed.version))) {
          runBridge.noteSaveVersion(actionsMatch[1], Number(parsed.version));
        }
      } catch {
        // Not JSON; ignore.
      }
    }
    if (
      typeof path === "string" &&
      path.startsWith("/v1/") &&
      typeof deps.onBuildMismatch === "function"
    ) {
      let parsedBody = null;
      if (text) {
        try {
          parsedBody = JSON.parse(text);
        } catch {
          parsedBody = null;
        }
      }
      if (responseSignalsBuildMismatch(response.status, parsedBody)) {
        try {
          await deps.onBuildMismatch();
        } catch {
          // Signalling the mismatch is best-effort.
        }
      }
    }
    return {
      status: response.status,
      body: text.length <= MAX_BODY_CHARS ? text : null,
    };
  }

  async function signIn(base, build, provider, lang) {
    const server = normalizeBase(base);
    const verifier = createVerifier();
    if (!storePendingSignIn({ verifier, base: server }, getStorage())) return;
    pending = verifier;
    const app = await challenge(verifier);
    // cancel() while the challenge was pending abandons the redirect.
    if (pending !== verifier) return;
    const location = getLocation();
    const page = `${location.origin}/shim/signin.html`;
    location.assign(
      `${server}/auth/${provider}/start?to=${encodeURIComponent(page)}&app=${app}`,
    );
  }

  function cancel() {
    pending = null;
    clearPendingSignIn(getStorage());
  }

  return {
    request,
    signIn,
    cancel,
    token: () => sessionToken(mirror),
  };
}
