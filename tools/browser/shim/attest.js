// Best-effort attestation of a local extraction.
//
// After a successful LOCAL extraction (setup page -> extractor worker -> OPFS
// generation activated), the client tells the private server which generation
// it holds: `POST /v1/files/attest { manifestHash, build, installKind, at }`
// authenticated with the online session's bearer token. The server answers
// `{ linked: true }`; invalid bodies get 400.
//
// This call is advisory and best-effort:
// - no-op when signed out (no token) — never talks to the network;
// - never called after P2P receive or zip import (only local extraction);
// - every failure (network, non-OK status, malformed response) is swallowed so
//   attestation can never fail setup.
//
// Import-safe in Node: no browser globals are touched at import time and
// `fetch` / `now` are injectable.

export const ATTEST_PATH = "/v1/files/attest";

export function normalizeBase(base) {
  return String(base ?? "").replace(/\/+$/, "");
}

/** Attestation endpoint URL: `${base}/v1/files/attest` (same-origin when base is empty). */
export function attestUrl(base) {
  return `${normalizeBase(base)}${ATTEST_PATH}`;
}

/** Build from the explicit value, then `globalThis.__d2Build`, then "dev". */
export function resolveBuild(build) {
  const value = build ?? globalThis.__d2Build ?? "dev";
  return typeof value === "string" && value.length > 0 ? value : String(value);
}

/**
 * Resolve a bearer token from a value or a getter (`online.token`,
 * `getToken`, `token` seams). Returns the trimmed non-empty token or null.
 */
export function resolveToken(token) {
  let value = token;
  if (typeof value === "function") {
    try {
      value = value();
    } catch {
      return null;
    }
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Pure attestation request body: `{ manifestHash, build, installKind, at }`. */
export function attestPayload({
  manifestHash,
  build,
  installKind = "browser",
  at = Date.now(),
} = {}) {
  return {
    manifestHash,
    build: resolveBuild(build),
    installKind: typeof installKind === "string" && installKind ? installKind : "browser",
    at,
  };
}

/**
 * Best-effort `POST /v1/files/attest`.
 *
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch] fetch implementation (defaults to globalThis.fetch)
 * @param {string} [options.base] API base; empty means same-origin relative URL
 * @param {string} [options.build] fork build
 * @param {string|(() => string|null)} [options.token] bearer token (or token getter)
 * @param {string} [options.manifestHash] generation manifestHash from extraction
 * @param {string} [options.installKind] "browser" (default) or another install kind
 * @param {() => number} [options.now] injectable clock for `at` (ms)
 * @returns {Promise<{ok: boolean, skipped?: boolean, reason?: string, status: number|null, linked?: boolean|null, error?: string}>}
 *   Resolves with `{ skipped: true, ok: false, reason: "no_token" }` when signed
 *   out; never rejects.
 */
export async function postAttest(options = {}) {
  let token;
  try {
    token = resolveToken(options?.token);
  } catch {
    token = null;
  }
  if (!token) return { ok: false, skipped: true, reason: "no_token" };

  try {
    const {
      fetch: fetchOption,
      base = "",
      build,
      manifestHash,
      installKind = "browser",
      now = () => Date.now(),
    } = options ?? {};

    const fetchImpl =
      typeof fetchOption === "function"
        ? fetchOption
        : (...args) => globalThis.fetch(...args);
    if (typeof fetchOption !== "function" && typeof globalThis.fetch !== "function") {
      return { ok: false, skipped: true, reason: "no_fetch", status: null };
    }

    let at;
    try {
      at = typeof now === "function" ? now() : Date.now();
    } catch {
      at = Date.now();
    }
    if (typeof at !== "number" || !Number.isFinite(at)) at = Date.now();

    const payload = attestPayload({ manifestHash, build, installKind, at });
    const headers = {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    };
    if (typeof payload.build === "string" && payload.build) {
      headers["x-d2s-build"] = payload.build;
    }

    const response = await fetchImpl(attestUrl(base), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const status = Number(response?.status);
    let linked = null;
    if (response && typeof response.json === "function") {
      try {
        const data = await response.json();
        if (data && typeof data === "object" && "linked" in data) {
          linked = Boolean(data.linked);
        }
      } catch {
        // Response body is advisory; ignore malformed or empty JSON.
      }
    }
    const ok = Number.isFinite(status)
      ? status >= 200 && status < 300
      : Boolean(response?.ok);
    return {
      ok,
      status: Number.isFinite(status) ? status : null,
      linked,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      linked: null,
      error: String(err?.message ?? err ?? "attest_failed"),
    };
  }
}
