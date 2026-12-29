// Site header auth indicator for all static pages (/, /leaderboards/,
// /patch-notes/, /claim/).
//
// The header ships `#d2s-site-auth` as a link to /claim/ with the default
// signed-out label ("Sign in" / "로그인"). When the shared storage mirror holds
// a bearer session, this module asks the private server who it belongs to
// (`GET /v1/me`) and swaps the label for the account name. An explicit 401
// clears the stored session; transient failures (network error, 5xx) leave the
// token intact so an outage never signs the player out.

import { sessionToken } from "./online.js";
import { createMirror } from "./storage.js";
import { createIdbBackend } from "./idb.js";

const SESSION_KEY = "session";
const ELEMENT_ID = "d2s-site-auth";

function normalizeBase(base) {
  return String(base ?? "").replace(/\/+$/, "");
}

function resolveBase(base) {
  if (typeof base === "string" && base.trim()) return normalizeBase(base.trim());
  try {
    const globalBase =
      globalThis.window?.__d2ApiBase ?? globalThis.__d2ApiBase;
    if (typeof globalBase === "string" && globalBase.trim()) {
      return normalizeBase(globalBase.trim());
    }
  } catch {
    // No global API base available.
  }
  return "";
}

function resolveBuild(build) {
  if (typeof build === "string" && build.trim()) return build.trim();
  if (typeof build === "function") {
    try {
      const value = build();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch {
      // Fall through to the global build.
    }
  }
  try {
    const globalBuild =
      globalThis.window?.__d2Build ?? globalThis.__d2Build;
    if (typeof globalBuild === "string" && globalBuild.trim()) {
      return globalBuild.trim();
    }
  } catch {
    // No global build available.
  }
  return null;
}

function resolveKit(kit) {
  if (typeof kit === "string" && kit.trim()) return kit.trim();
  if (typeof kit === "function") {
    try {
      const value = kit();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch {
      // Fall through to the global kit id.
    }
  }
  try {
    const globalKit =
      globalThis.window?.__d2LockId ??
      globalThis.window?.__d2KitId ??
      globalThis.__d2LockId ??
      globalThis.__d2KitId;
    if (typeof globalKit === "string" && globalKit.trim()) {
      return globalKit.trim();
    }
  } catch {
    // No global kit id available.
  }
  return null;
}

function findElement(doc) {
  if (!doc) return null;
  try {
    return (
      doc.querySelector?.(`#${ELEMENT_ID}`) ??
      doc.getElementById?.(ELEMENT_ID) ??
      null
    );
  } catch {
    return null;
  }
}

function markSignedIn(el, signedIn) {
  if (!el) return;
  if (signedIn) {
    if (el.dataset) el.dataset.signedIn = "1";
    else el.setAttribute?.("data-signed-in", "1");
  } else {
    if (el.dataset) delete el.dataset.signedIn;
    el.removeAttribute?.("data-signed-in");
  }
}

async function readJson(response) {
  if (typeof response?.json === "function") {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  if (typeof response?.text === "function") {
    try {
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Resolves the site-header link state for the current session.
 *
 * Accepts injectable `{ document, fetch, mirror, base, build, kit }`; anything
 * omitted falls back to the browser globals and the shared `d2s-web`
 * IndexedDB mirror.
 */
export async function initSiteAuth(deps = {}) {
  const doc =
    deps.document ??
    (typeof document !== "undefined" ? document : null);
  const el = findElement(doc);
  if (!el) return { signedIn: false };

  let mirror = deps.mirror;
  if (!mirror) {
    mirror = createMirror(createIdbBackend());
    if (typeof mirror.load === "function") {
      try {
        await mirror.load();
      } catch {
        // An unreadable mirror behaves as an empty one (signed out).
      }
    }
  }

  const token = sessionToken(mirror);
  if (!token) return { signedIn: false };

  const fetchImpl =
    deps.fetch ?? ((...args) => globalThis.fetch(...args));
  const base = resolveBase(deps.base);
  const build = resolveBuild(deps.build);
  const kit = resolveKit(deps.kit);

  const headers = { authorization: `Bearer ${token}` };
  if (build) headers["x-d2s-build"] = build;
  if (kit) headers["x-d2s-kit"] = kit;

  let response;
  try {
    response = await fetchImpl(`${base}/v1/me`, {
      method: "GET",
      credentials: "include",
      headers,
    });
  } catch {
    return { signedIn: false, transient: true };
  }

  if (response?.status === 401) {
    try {
      mirror.set?.(SESSION_KEY, "", true);
      if (typeof mirror.flush === "function") await mirror.flush();
    } catch {
      // The signed-out state is still reflected in the header.
    }
    markSignedIn(el, false);
    return { signedIn: false, cleared: true };
  }

  if (!response?.ok) {
    // 5xx (or any non-401 failure) is transient: keep the token.
    return { signedIn: false, transient: true };
  }

  const body = await readJson(response);
  const account = body?.account ?? body ?? null;
  const label =
    (typeof account?.name === "string" && account.name.trim()) ||
    (typeof account?.id === "string" && account.id.trim()) ||
    "";
  if (label) el.textContent = label;
  markSignedIn(el, true);
  return { signedIn: true, account };
}

function autoInit() {
  if (typeof document === "undefined") return;
  const el = findElement(document);
  if (!el) return;
  try {
    const pending = initSiteAuth();
    if (pending && typeof pending.catch === "function") {
      pending.catch(() => {});
    }
  } catch {
    // Header auth is best-effort; never break page boot.
  }
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener?.("DOMContentLoaded", autoInit, { once: true });
  } else if (findElement(document)) {
    autoInit();
  }
}
