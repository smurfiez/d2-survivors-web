// Shim entry: storage mirror, bridge globals, touch layer and replay line.
// Importable in Node: no browser globals are touched at import time, and every
// browser dependency has an injection seam on initShim(options) so the whole
// boot path is unit-testable without a browser.
import { readActiveDetailed, sweepOrphanGenerations } from "./opfs.js";
import { createMirror } from "./storage.js";
import { createIdbBackend } from "./idb.js";
import {
  installAppBridge,
  isCoarseOnlyPointer,
  shouldDisableBackgroundReplays,
} from "./bridge-app.js";
import { installUpdateBridge } from "./bridge-update.js";
import { installDesktopBridge } from "./bridge-desktop.js";
import { createOnline } from "./online.js?v=3";
import { shouldEnableTouch, installTouch } from "./touch.js";
import { createReplayManager, FrameGate } from "./replay-manager.js?v=2";
import { createWsTransport } from "./ws-transport.js?v=2";
import { createWsRunClient, detectClientTamper } from "./ws-run-client.js?v=4";
import { computeClientDataHash } from "./data-hash.js";
import { ensureValidatorKey } from "./validator-key.js";
import { createSetupDeps } from "./extract/setup-deps.js?v=3";

const DEFAULT_BUILD = "dev";

function targetBuild(target) {
  if (typeof target?.__d2Build === "string" && target.__d2Build) return target.__d2Build;
  try {
    if (typeof globalThis.__d2Build === "string" && globalThis.__d2Build) {
      return globalThis.__d2Build;
    }
  } catch {
    // No global build available.
  }
  return DEFAULT_BUILD;
}

function targetKitId(target) {
  for (const read of [
    () => target?.__d2KitId,
    () => target?.__d2LockId,
    () => globalThis.__d2KitId,
    () => globalThis.__d2LockId,
  ]) {
    try {
      const value = read();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch { /* ignore blocked accessor */ }
  }
  return null;
}

/**
 * Gate the game until an active OPFS generation with a manifest hash exists.
 * Game/build updates never invalidate files by themselves: only a different
 * extraction fingerprint (the code that produced the files) gates. Generations
 * written before extractor fingerprints existed are accepted as they are.
 */
export const shouldGate = (active, expectedExtractor = null) =>
  !active ||
  !active.manifestHash ||
  Boolean(expectedExtractor && active.extractor && active.extractor !== expectedExtractor);

const SERVICE_WORKER_PATH = "/sw.js";
const SERVICE_WORKER_SCOPE = "/";
const SERVICE_WORKER_READY_TIMEOUT_MS = 5000;
const SERVICE_WORKER_CONTROLLER_TIMEOUT_MS = 1500;
const OWN_FILES_KEY = "d2s:files";
const OWN_FILES_VALUE = "own";
const LAST_GATE_KEY = "d2s:last-gate";

function gateReason(active, expected, detail) {
  if (!active) {
    if (detail?.reason === "read-error") return `read-error:${detail.errorName}`;
    if (detail?.reason === "missing" || detail?.reason === "invalid") return detail.reason;
    return "invalid";
  }
  if (expected && active.extractor && active.extractor !== expected) {
    return `extractor-mismatch:${active.extractor}!=${expected}`;
  }
  return "invalid";
}

function recordGateFailure(target, active, expected, detail) {
  const reason = gateReason(active, expected, detail);
  try {
    target?.sessionStorage?.setItem?.(LAST_GATE_KEY, reason);
  } catch {
    // sessionStorage can be missing or blocked; diagnostics are best-effort.
  }
  try {
    console.warn(`[d2s] game gate: ${reason}`);
  } catch {
    // Warning is best-effort.
  }
  return false;
}

function clearGateFailure(target) {
  try {
    target?.sessionStorage?.removeItem?.(LAST_GATE_KEY);
  } catch {
    // sessionStorage can be missing or blocked; diagnostics are best-effort.
  }
}

/** Mark the device's OPFS files as "own" so the stock d2url choice_n() is true. */
function markOwnFiles(target) {
  try {
    const storage = target?.localStorage;
    if (!storage || typeof storage.setItem !== "function") return;
    // Stock fn38 drops "own" files on coarse-only pointers (phones) when
    // hostedFiles is true, writing "hosted" and reloading. Keep that marker
    // after the drop so our subsequent boot does not loop; the SW registered
    // here still serves /d2 and hostedFiles keeps the stock fetch wrapper open.
    if (isCoarseOnlyPointer(target)) {
      let current = null;
      try {
        if (typeof storage.getItem === "function") current = storage.getItem(OWN_FILES_KEY);
      } catch {
        current = null;
      }
      if (current === "hosted") return;
    }
    storage.setItem(OWN_FILES_KEY, OWN_FILES_VALUE);
  } catch {
    // localStorage can be unavailable/blocked; the SW controller still answers /d2.
  }
}

/**
 * Register /sw.js (scope /) and best-effort wait for it to be ready and to
 * control this page. All browser APIs come from target.navigator so Node tests
 * can inject a fake navigator/serviceWorker. Never throws.
 */
async function ensureGameServiceWorker(target, options = {}) {
  const sw = target?.navigator?.serviceWorker;
  if (!sw || typeof sw.register !== "function") return false;
  const readyTimeoutMs = Math.max(0, Number(options.serviceWorkerReadyTimeoutMs ?? SERVICE_WORKER_READY_TIMEOUT_MS));
  const controllerTimeoutMs = Math.max(
    0,
    Number(options.serviceWorkerControllerTimeoutMs ?? SERVICE_WORKER_CONTROLLER_TIMEOUT_MS),
  );
  try {
    await sw.register(options.serviceWorkerPath ?? SERVICE_WORKER_PATH, {
      scope: options.serviceWorkerScope ?? SERVICE_WORKER_SCOPE,
    });
  } catch {
    return false;
  }
  if (sw.ready && typeof sw.ready.then === "function") {
    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        resolve();
      };
      timer = setTimeout(finish, readyTimeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
      Promise.resolve(sw.ready).then(finish, finish);
    });
  }
  if (!sw.controller) {
    await new Promise((resolve) => {
      let done = false;
      let timer = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer !== null) clearTimeout(timer);
        try {
          if (typeof sw.removeEventListener === "function") {
            sw.removeEventListener("controllerchange", onChange);
          }
        } catch {
          // ignore listener cleanup errors
        }
        resolve();
      };
      const onChange = () => {
        if (sw.controller) finish();
      };
      try {
        if (typeof sw.addEventListener === "function") {
          sw.addEventListener("controllerchange", onChange);
        }
      } catch {
        // ignore listener registration errors
      }
      timer = setTimeout(finish, controllerTimeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
      if (sw.controller) finish();
    });
  }
  return true;
}

function memoryBackend() {
  return {
    async loadAll() {
      return {};
    },
    async put() {},
  };
}

function defaultLocale(target) {
  return () => {
    try {
      return target?.navigator?.languages?.[0] ?? target?.navigator?.language ?? null;
    } catch {
      return null;
    }
  };
}

// Browser Fullscreen API for bridge-app's fullscreen deps.
function createFullscreen(target) {
  const listeners = new Set();
  const doc = target?.document;
  const emit = () => {
    let on = false;
    try {
      on = Boolean(doc?.fullscreenElement);
    } catch {
      on = false;
    }
    for (const listener of [...listeners]) {
      try {
        listener(on);
      } catch {
        // A broken listener must not stop the others.
      }
    }
  };
  if (doc && typeof doc.addEventListener === "function") {
    try {
      doc.addEventListener("fullscreenchange", emit);
      doc.addEventListener("webkitfullscreenchange", emit);
    } catch {
      // No fullscreen events available.
    }
  }
  return {
    is() {
      try {
        return Boolean(doc?.fullscreenElement);
      } catch {
        return false;
      }
    },
    set(on) {
      try {
        if (on) {
          const el = doc?.documentElement;
          if (el && typeof el.requestFullscreen === "function") {
            return Promise.resolve(el.requestFullscreen()).catch(() => {});
          }
        } else if (doc && doc.fullscreenElement && typeof doc.exitFullscreen === "function") {
          return Promise.resolve(doc.exitFullscreen()).catch(() => {});
        }
      } catch {
        // Fullscreen was refused; bridge callers ignore the result.
      }
      return Promise.resolve();
    },
    on(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// app:facts shape (main.cjs) with platform "web" for the browser shim.
function createFacts(target, active) {
  return () => {
    let memory = {};
    try {
      const pm = target?.performance?.memory;
      if (pm && Number.isFinite(pm.usedJSHeapSize)) {
        const now = Math.round(pm.usedJSHeapSize);
        memory = { page: { now, peak: now } };
      }
    } catch {
      memory = {};
    }
    return {
      memory,
      gpu: { webgl: "?", gpu_compositing: "?", angle: "?" },
      gone: [],
      asar: "?",
      data: active
        ? {
            app: String(active.build ?? "?"),
            audio: "?",
            at: String(active.at ?? ""),
          }
        : null,
      platform: "web",
    };
  };
}

// Local-only report handler: delegates to setup deps' report, normalising its
// non-numeric default status to a numeric HTTP-like answer for the app bridge.
function createReport(setupDeps) {
  return async (body) => {
    try {
      const result = await setupDeps?.report?.(body);
      if (result && typeof result === "object" && typeof result.status === "number") {
        return result;
      }
    } catch {
      // Reports are best-effort.
    }
    return { status: 200, error: null };
  };
}

// FrameGate wired like main.cjs's replay manager state(): a run beginning
// resets the baseline, and each frameP95 update reports whether a replay is
// currently running.
function createReplayGate() {
  const frameGate = new FrameGate();
  let wasFree = false;
  let getPending = () => 0;
  return {
    bind(get) {
      getPending = typeof get === "function" ? get : () => 0;
    },
    state(next) {
      const now = Date.now();
      const free = next?.free === true;
      if (!free && wasFree) frameGate.runBegan(now);
      wasFree = free;
      const p95 = next?.frameP95;
      if (typeof p95 === "number" && p95 > 0) {
        let replaying = false;
        try {
          replaying = getPending() > 0;
        } catch {
          replaying = false;
        }
        frameGate.report(p95, replaying, now);
      }
    },
    ok() {
      return !frameGate.held(Date.now());
    },
  };
}

// Replay transport over fetch with the online session's bearer token.
// `apiBase` comes from window.__d2ApiBase (injected by serve.mjs); when empty
// the requests are same-origin relative (dev server proxy/fixture).
export function createReplayTransport({ target, apiBase, online, fetch: fetchOverride }) {
  const base = String(apiBase ?? "").replace(/\/+$/, "");
  const getFetch = () => {
    if (typeof fetchOverride === "function") return fetchOverride;
    if (typeof target?.fetch === "function") return target.fetch.bind(target);
    return globalThis.fetch.bind(globalThis);
  };
  const buildName = () => targetBuild(target);
  const headersFor = (json) => {
    const headers = {};
    if (json) headers["content-type"] = "application/json";
    const build = buildName();
    if (build) headers["x-d2s-build"] = build;
    const kit = targetKitId(target);
    if (kit) headers["x-d2s-kit"] = kit;
    let token = null;
    try {
      token = online?.token?.() ?? null;
    } catch {
      token = null;
    }
    if (typeof token === "string" && token) headers.authorization = `Bearer ${token}`;
    return headers;
  };
  async function request(method, path, body, { json = true } = {}) {
    const init = { method, headers: headersFor(body !== undefined) };
    if (body !== undefined) init.body = JSON.stringify(body);
    const response = await getFetch()(`${base}${path}`, init);
    if (!response || response.ok === false || (response.status && response.status >= 400)) {
      const status = response?.status ?? 0;
      if (response && typeof response.text === "function") {
        try {
          await response.text();
        } catch {
          // Ignore body drain errors.
        }
      }
      const error = new Error(`replay ${method} ${path} failed: HTTP ${status}`);
      error.status = status;
      throw error;
    }
    if (!json) return response;
    let text = "";
    try {
      text = await response.text();
    } catch {
      text = "";
    }
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }
  return {
    async lease() {
      const answer = await request("POST", "/v1/replays/lease", { slots: 1 });
      if (!answer || answer.none || !answer.lease || !answer.job) return null;
      return answer;
    },
    async kit(build) {
      const response = await request(
        "GET",
        `/v1/replays/kit/${encodeURIComponent(build ?? buildName())}`,
        undefined,
        { json: false },
      );
      return new Uint8Array(await response.arrayBuffer());
    },
    async verdict(leaseOrPayload, legacyVerdict) {
      if (typeof leaseOrPayload === "string") {
        const answer = await request(
          "POST",
          `/v1/replays/lease/${encodeURIComponent(leaseOrPayload)}`,
          { verdict: legacyVerdict },
        );
        return answer ?? {};
      }
      const payload = leaseOrPayload ?? {};
      const leaseId = payload.leaseId;
      if (typeof leaseId !== "string" || !leaseId) {
        throw new Error("replay verdict needs a leaseId");
      }
      const answer = await request(
        "POST",
        `/v1/replays/lease/${encodeURIComponent(leaseId)}`,
        payload,
      );
      return answer ?? {};
    },
    async drop(lease) {
      await request("POST", `/v1/replays/lease/${encodeURIComponent(lease)}/drop`, {});
    },
    async key(jwk, turnstile) {
      const body = { jwk };
      if (typeof turnstile === "string" && turnstile.trim()) body.turnstile = turnstile.trim();
      const answer = await request("POST", "/v1/replays/key", body);
      return answer ?? {};
    },
  };
}

// Resolves the /ws-game endpoint from the runtime API base, else same origin.
function wsGameUrlFor(target) {
  const raw = String(target?.__d2ApiBase ?? "").trim() || String(target?.location?.origin ?? "").trim();
  if (!raw) return "/ws-game";
  try {
    const url = new URL(raw, target?.location?.href || "http://localhost");
    url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
    url.pathname = "/ws-game";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "/ws-game";
  }
}

// Push-only replay transport: verdicts and drops go back over /ws-game instead
// of polling HTTP leases.
function createPushReplayTransport(wsRun) {
  return {
    async lease() {
      return null;
    },
    async kit() {
      return new Uint8Array();
    },
    async verdict(leaseOrPayload, legacyVerdict) {
      let lease = null;
      let verdict = null;
      if (typeof leaseOrPayload === "string") {
        lease = leaseOrPayload;
        verdict = legacyVerdict ?? {};
      } else if (leaseOrPayload && typeof leaseOrPayload === "object") {
        lease = leaseOrPayload.leaseId ?? leaseOrPayload.lease ?? null;
        verdict = leaseOrPayload;
      }
      if (typeof lease !== "string" || !lease) throw new Error("replay verdict needs a leaseId");
      await wsRun.sendVerdict(lease, verdict);
      return {};
    },
    async drop(lease, reason = "dropped") {
      await wsRun.dropLease(lease, reason);
    },
  };
}

function createWsRuntime({ target, online, onPush, WebSocket: WebSocketImpl }) {
  if (target && typeof target === "object") {
    try {
      target.__d2DiagTamper ??= () => detectClientTamper(target, target.document);
    } catch {
      // A frozen or restricted target may reject writes.
    }
  }
  const wsTransport = createWsTransport({
    wsUrl: wsGameUrlFor(target),
    getAuth: () => {
      let token = null;
      try {
        token = online?.token?.() ?? null;
      } catch {
        token = null;
      }
      const lockId =
        typeof target?.__d2LockId === "string" && target.__d2LockId.trim()
          ? target.__d2LockId.trim()
          : "dev";
      return {
        token: token || "",
        build: targetBuild(target),
        lockId,
        engineFamily: target?.__d2sElectrobunReplay ? "electrobun" : "browser",
      };
    },
    onPush: (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (typeof onPush === "function") onPush(msg);
      if (
        msg.type === "run_finalized" ||
        msg.type === "save_restored" ||
        msg.type === "hc_grace"
      ) {
        try {
          target.__d2sLastPush = msg;
        } catch {
          // A frozen target may reject writes; the push was still handled.
        }
      }
      if (msg.type === "save_restored") {
        const CustomEventImpl = target?.CustomEvent ?? globalThis.CustomEvent;
        if (typeof CustomEventImpl === "function" && typeof target?.dispatchEvent === "function") {
          try {
            target.dispatchEvent(new CustomEventImpl("d2s:save-restored", { detail: msg }));
          } catch { /* the game may not be listening yet */ }
        }
      }
    },
    WebSocket: WebSocketImpl,
  });
  const wsRun = createWsRunClient(wsTransport, { target });
  // OnlineRun owns pause accounting (hidden() / stop()) and sends hidden-page epochs through the run protocol, so the
  // automatic visibility pause hook is not installed here: it double-counted pause_start/pause_end beside the run's
  // own hidden batch. attachVisibilityPause remains available for explicit, standalone use.
  return { wsTransport, wsRun };
}

// Prefers Electrobun's native Bun pool bridge when present; otherwise spawns
// the pre-bundled @d2s/replay browser worker at /shim/replay-worker.js.
function createReplaySpawn(target, WorkerImpl) {
  const spawnWorker = (handlers) => {
    const Ctor =
      WorkerImpl ??
      target?.Worker ??
      (typeof globalThis !== "undefined" ? globalThis.Worker : undefined);
    if (typeof Ctor !== "function") throw new Error("replay: Web Workers are not available");
    const worker = new Ctor("/shim/replay-worker.js", { type: "module" });
    const onMessage = (event) => {
      const message =
        event && typeof event === "object" && "data" in event ? event.data : event;
      handlers.onMessage(message);
    };
    const onExit = () => handlers.onExit();
    if (typeof worker.addEventListener === "function") {
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onExit);
      worker.addEventListener("messageerror", onExit);
    } else {
      worker.onmessage = onMessage;
      worker.onerror = onExit;
    }
    return {
      postMessage(message) {
        worker.postMessage(message);
      },
      terminate() {
        try {
          worker.terminate();
        } catch {
          // Already gone.
        }
      },
    };
  };
  const nativeBridge = target?.__d2sElectrobunReplay;
  if (nativeBridge && typeof nativeBridge.run === "function") {
    return (handlers) => {
      let alive = true;
      let fallback = null;
      let pending = null;
      const useWorker = () => {
        if (!alive || fallback) return;
        fallback = spawnWorker(handlers);
        const message = pending;
        pending = null;
        if (message) fallback.postMessage(message);
      };
      return {
        postMessage(message) {
          if (!alive || !message || message.type !== "run") return;
          pending = message;
          Promise.resolve()
            .then(() => nativeBridge.run(message.job, message.due))
            .then(
              (verdict) => {
                if (!alive || fallback || !verdict || typeof verdict !== "object") {
                  useWorker();
                  return;
                }
                pending = null;
                handlers.onMessage({ type: "verdict", verdict });
              },
              () => useWorker(),
            );
        },
        terminate() {
          alive = false;
          pending = null;
          try { fallback?.terminate(); } catch { /* already gone */ }
        },
      };
    };
  }
  return spawnWorker;
}

function installTouchIfNeeded(target, options, touchInstaller, playPage) {
  const touchOpt = options.touch;
  let shouldTouch = shouldEnableTouch;
  let touchInstall = touchInstaller ?? installTouch;
  if (typeof touchOpt === "boolean") {
    shouldTouch = () => touchOpt;
  } else if (touchOpt && typeof touchOpt === "object") {
    shouldTouch = touchOpt.shouldEnableTouch ?? touchOpt.shouldEnable ?? shouldTouch;
    touchInstall = touchOpt.installTouch ?? touchOpt.install ?? touchInstall;
  }
  const matchMedia =
    typeof target.matchMedia === "function" ? target.matchMedia.bind(target) : target.matchMedia;
  if (shouldTouch(matchMedia, target.location?.search)) {
    touchInstall(target.document, { playPage });
  }
}

/**
 * Setup-page bootstrap: loads the storage mirror (so attestation can read the
 * signed-in session token), builds the setup deps and installs `d2desktop`.
 * Called by the setup page before its own bundle runs; the game gate is not
 * consulted here (setup is exactly where a missing generation is fixed).
 *
 * @param {{ target?: Window, root?: FileSystemDirectoryHandle, backend?: object,
 *   installers?: Record<string, Function>, online?: object, setupDeps?: object,
 *   mirror?: object }} [options]
 * @returns {Promise<object>} the setup deps installed on target.d2desktop
 */
export async function initSetup(options = {}) {
  const target = options.target ?? (typeof window !== "undefined" ? window : {});
  const installers = {
    installDesktopBridge,
    installTouch,
    createSetupDeps,
    createOnline,
    createMirror,
    createIdbBackend,
    ...(options.installers ?? {}),
  };
  const backend =
    options.backend ??
    (typeof indexedDB !== "undefined" ? installers.createIdbBackend() : memoryBackend());
  const mirror = options.mirror ?? installers.createMirror(backend);
  const loading = mirror.load().catch(() => {});
  const online =
    options.online ??
    installers.createOnline({ mirror, location: target.location, build: targetBuild(target) });
  const build = targetBuild(target);
  const apiBase = target.__d2ApiBase ?? "";
  const setupDeps =
    options.setupDeps ??
    installers.createSetupDeps({ root: options.root, build, apiBase, online });
  installers.installDesktopBridge(target, setupDeps);

  try {
    if (target?.d2app && typeof target.d2app === "object") {
      const { wsTransport, wsRun } = createWsRuntime({
        target,
        online,
        WebSocket: options.WebSocket,
      });
      target.d2app.wsRun = wsRun;
      target.d2app.wsTransport = wsTransport;
    }
  } catch { /* WS transport optional during boot */ }
  installTouchIfNeeded(target, options, installers.installTouch, false);
  await loading;
  return setupDeps;
}

/**
 * Initialise the shim. Returns true when an active OPFS generation is present
 * (bridges, touch layer and replay manager installed), false when the game
 * must be redirected to /setup.html (nothing installed).
 *
 * @param {{
 *   root?: FileSystemDirectoryHandle,
 *   target?: Window,
 *   backend?: { loadAll?: Function, put?: Function },
 *   installers?: Record<string, Function>,
 *   online?: object,
 *   setupDeps?: object,
 *   replay?: object,
 *   touch?: boolean | object,
 *   mirror?: object,
 *   locale?: Function,
 *   fullscreen?: object,
 *   facts?: Function,
 *   report?: Function,
 * }} [options]
 * @returns {Promise<boolean>}
 */
export async function initShim(options = {}) {
  const target = options.target ?? (typeof window !== "undefined" ? window : {});
  const expectedExtractor = options.extractor ?? target?.__d2Extractor ?? null;
  const expected = typeof expectedExtractor === "string" ? expectedExtractor : null;

  let root = options.root ?? null;
  let active = null;
  let usedNative = false;
  const androidAssets = target?.__d2sAndroidAssets;
  if (androidAssets && typeof androidAssets.readActive === "function") {
    let nativeActive = null;
    let checked = false;
    try {
      nativeActive = await androidAssets.readActive();
      checked = true;
    } catch {
      nativeActive = null;
      checked = false;
    }
    if (checked && nativeActive) {
      active = nativeActive;
      usedNative = true;
    }
  }
  if (usedNative) {
    if (shouldGate(active, expected)) {
      return recordGateFailure(target, active, expected, null);
    }
  } else {
    if (!root) root = options.root ?? (await navigator.storage.getDirectory());
    const detail = await readActiveDetailed(root, { delaysMs: options.opfsRetryDelaysMs });
    active = detail.active;
    if (shouldGate(active, expected)) {
      return recordGateFailure(target, active, expected, detail);
    }
  }
  try {
    target.__d2ShimActive = true;
  } catch {
    // A frozen target cannot carry the flag.
  }

  // The stock boot gate on /play/ registers sw.js only when localStorage
  // d2s:files === "own" (and on phones v292 is false, so it never registers).
  // Register it here for every active device, wait for control, and set the
  // own marker so choice_n() is true and d2url emits plain /d2/<path> URLs
  // served by the service worker from the active OPFS generation.
  const swReady = ensureGameServiceWorker(target, options);
  if (!usedNative && root) {
    try {
      await sweepOrphanGenerations(root, active.gen);
    } catch {
      // Sweeping leaked staging generations is best-effort.
    }
  }

  const installers = {
    installUpdateBridge,
    installAppBridge,
    installDesktopBridge,
    installTouch,
    createSetupDeps,
    createOnline,
    createMirror,
    createIdbBackend,
    ...(options.installers ?? {}),
  };

  const backend =
    options.backend ??
    (typeof indexedDB !== "undefined" ? installers.createIdbBackend() : memoryBackend());
  const mirror = options.mirror ?? installers.createMirror(backend);
  await mirror.load();

  let updateBridge = null;
  const online =
    options.online ??
    installers.createOnline({
      mirror,
      location: target.location,
      build: targetBuild(target),
      checkBuildMatch: () =>
        updateBridge
          ? updateBridge.checkWebUpdate({ force: true })
          : Promise.resolve({ ok: false }),
      onBuildMismatch: (served) =>
        updateBridge ? updateBridge.notifyMismatch(served) : undefined,
    });
  const build = targetBuild(target);
  const apiBase = target.__d2ApiBase ?? "";
  const setupDeps =
    options.setupDeps ??
    installers.createSetupDeps({ root, build, apiBase, online });

  const facts = options.facts ?? createFacts(target, active);
  const report = options.report ?? createReport(setupDeps);

  const replayOpts = options.replay ?? {};
  const kitId = targetKitId(target);
  const backgroundReplaysEnabled = !shouldDisableBackgroundReplays(target);

  let manager = null;
  let wsRuntime = null;
  let dataHashPromise = null;
  const announceWorkerReady = () => {
    if (!backgroundReplaysEnabled) return;
    if (!wsRuntime?.wsRun || typeof wsRuntime.wsRun.workerReady !== "function") return;
    try {
      const family = target?.__d2sElectrobunReplay ? "electrobun" : "browser";
      if (!dataHashPromise) {
        dataHashPromise = Promise.resolve()
          .then(() => computeClientDataHash({ root, active, target }))
          .catch(() => null);
      }
      void dataHashPromise
        .then((dataHash) => wsRuntime.wsRun.workerReady(1, family, dataHash))
        .catch(() => {});
    } catch { /* worker readiness is best-effort */ }
  };
  try {
    wsRuntime = createWsRuntime({
      target,
      online,
      WebSocket: replayOpts.WebSocket ?? options.WebSocket,
      onPush: (msg) => {
        if (msg.type === "verify_job" && msg.job) {
          manager?.handlePushedLease?.(msg);
        }
        if (msg.type === "auth_ok") announceWorkerReady();
      },
    });
  } catch {
    wsRuntime = null;
  }

  // Silent validator-key bootstrap on signed-in initShim: best-effort, never
  // blocks play, and yields null (unsigned verdicts) when WebCrypto/IDB are
  // unavailable or when the player is signed out.
  let validatorKey = null;
  const injectedValidatorKey = backgroundReplaysEnabled
    ? options.validatorKey !== undefined
      ? options.validatorKey
      : replayOpts.validatorKey
    : null;
  if (backgroundReplaysEnabled && injectedValidatorKey === false) {
    validatorKey = null;
  } else if (backgroundReplaysEnabled && injectedValidatorKey !== undefined && injectedValidatorKey !== null) {
    validatorKey = injectedValidatorKey;
  } else if (backgroundReplaysEnabled) {
    let signedIn = false;
    try {
      const token = online?.token?.();
      signedIn = typeof token === "string" && token.length > 0;
    } catch {
      signedIn = false;
    }
    let idbFactory = options.indexedDB ?? replayOpts.indexedDB ?? null;
    if (idbFactory === null) {
      try {
        idbFactory = target?.indexedDB ?? (typeof indexedDB !== "undefined" ? indexedDB : null);
      } catch {
        idbFactory = null;
      }
    }
    const cryptoImpl =
      options.crypto ?? replayOpts.crypto ?? target?.crypto ?? globalThis.crypto ?? null;
    if (signedIn && idbFactory && cryptoImpl?.subtle) {
      let keyPromise;
      try {
        keyPromise = ensureValidatorKey({
          target,
          fetch: replayOpts.fetch ?? options.fetch,
          apiBase,
          online,
          build,
          kitId: kitId ?? undefined,
          indexedDB: idbFactory,
          crypto: cryptoImpl,
          ...(options.validatorKeyOptions ?? replayOpts.validatorKeyOptions ?? {}),
        });
      } catch {
        keyPromise = Promise.resolve(null);
      }
      keyPromise = Promise.resolve(keyPromise).catch(() => null);
      validatorKey = {
        ready: keyPromise,
        async signPayload(text) {
          const key = await new Promise((resolve) => {
            let settled = false;
            const finish = (value) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(value);
            };
            const timer = setTimeout(() => finish(null), 3000);
            if (timer && typeof timer.unref === "function") timer.unref();
            Promise.resolve(keyPromise).then(finish, () => finish(null));
          });
          if (!key || typeof key.signPayload !== "function") return null;
          try {
            return await key.signPayload(text);
          } catch {
            return null;
          }
        },
      };
    }
  }

  let replayGate = null;
  if (!backgroundReplaysEnabled) {
    // Mobile: no replay manager, worker, transport, gate or validator key. A
    // prebuilt test seam still receives the normalized state for assertions.
    if (typeof replayOpts.setState === "function") manager = replayOpts;
  } else if (typeof replayOpts.setState === "function") {
    // Prebuilt manager seam for tests.
    manager = replayOpts;
  } else {
    replayGate = replayOpts.gate ?? createReplayGate();
    const legacyHttpPolling =
      replayOpts.pollLeases === true || typeof replayOpts.fetch === "function";
    const transport =
      replayOpts.transport ??
      (legacyHttpPolling || !wsRuntime
        ? createReplayTransport({ target, apiBase, online, fetch: replayOpts.fetch })
        : createPushReplayTransport(wsRuntime.wsRun));
    manager = createReplayManager({
      transport,
      spawn: replayOpts.spawn ?? createReplaySpawn(target, replayOpts.Worker),
      gate: replayGate,
      now: replayOpts.now ?? (() => Date.now()),
      timers: replayOpts.timers ?? {
        set: (fn, ms) => setTimeout(fn, ms),
        clear: (timer) => clearTimeout(timer),
      },
      log:
        replayOpts.log ??
        ((line) => {
          try {
            console.log(`[replays] ${line}`);
          } catch {
            // Logging is best-effort.
          }
        }),
      validatorKey,
      kitId: () => targetKitId(target),
      pollLeases: legacyHttpPolling,
      navigator: target?.navigator ?? (typeof globalThis !== "undefined" ? globalThis.navigator : undefined),
      ...(replayOpts.userAgent !== undefined ? { userAgent: replayOpts.userAgent } : {}),
      publicDir: replayOpts.publicDir,
      d2Dir: replayOpts.d2Dir,
    });
    if (replayGate && typeof replayGate.bind === "function") {
      replayGate.bind(() => manager.pending());
    }
  }

  updateBridge = installers.installUpdateBridge(target, {
    build,
    lockId: target.__d2LockId ?? null,
    webRev: target.__d2WebRev ?? null,
    serviceWorker: target?.navigator?.serviceWorker,
    shellUpdate: target?.__d2sShellUpdate ?? null,
  });
  try {
    target.__d2sCheckBuildMatch = () =>
      updateBridge
        ? updateBridge.checkWebUpdate({ force: true })
        : Promise.resolve({ ok: false });
    target.__d2sNotifyBuildMismatch = (served) =>
      updateBridge ? updateBridge.notifyMismatch(served) : undefined;
  } catch {
    // A frozen target cannot expose the gate; online start falls back to the server check.
  }
  installers.installAppBridge(target, {
    mirror,
    locale: options.locale ?? defaultLocale(target),
    fullscreen: options.fullscreen ?? createFullscreen(target),
    online,
    replays: (state) => {
      if (replayGate && typeof replayGate.state === "function") {
        try {
          replayGate.state(state);
        } catch {
          // A gate failure must not block the replay state update.
        }
      }
      if (manager && typeof manager.setState === "function") manager.setState(state);
    },
    facts,
    report,
  });
  if (wsRuntime && target.d2app && typeof target.d2app === "object") {
    target.d2app.wsRun = wsRuntime.wsRun;
    target.d2app.wsTransport = wsRuntime.wsTransport;
    const explicitSocket = replayOpts.WebSocket ?? options.WebSocket;
    const realBrowser = typeof globalThis.window !== "undefined" && target === globalThis.window;
    if (explicitSocket || realBrowser) {
      void wsRuntime.wsTransport.connect().then(() => announceWorkerReady()).catch(() => {});
    } else if (wsRuntime.wsTransport.state?.authed) {
      announceWorkerReady();
    }
  }
  installers.installDesktopBridge(target, setupDeps);

  installTouchIfNeeded(target, options, installers.installTouch, true);

  await swReady;
  markOwnFiles(target);
  clearGateFailure(target);
  return true;
}
