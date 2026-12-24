// Sync page controller: transfer the active OPFS asset pack to another device.
//
// Modes (parsed from location.search):
//   ?mode=send (or no params on desktop) -> connect signaling, CREATE_ROOM,
//       show QR (${origin}/play/?sync=<roomId>) + 6-char code, wait for a peer,
//       stream the pack with sendAssets, or download the pack as a .zip.
//   ?mode=send&from=play (or ?from=play) -> focused Play on Mobile entry: same
//       sender/QR flow with phone copy, no Send/Receive tabs and a Back link.
//   ?sync=XXXXXX -> receiving state immediately: JOIN_ROOM -> receiveAssets ->
//       quota check against META.totalBytes -> progress -> pack-done ->
//       add-to-home-screen step (unless standalone) -> /play/.
//   ?mode=receive -> receiving UI (manual code entry + .zip import).
// Always available on the receive side: manual 6-char code entry and
// Import .zip File (<input type=file accept=".zip"> -> file.stream() -> the
// asset-pack worker import path).
//
// Pure helpers are exported for Node tests; DOM wiring runs only when
// `document` exists. Browser-only globals are read lazily.

import {
  clearSyncStaging,
  connectSignaling,
  createStagingStore,
  receiveAssets,
  sendAssets,
} from "./asset-sync.js?v=4";

export const SYNC_CODE_LENGTH = 6;
export const SYNC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SYNC_FALLBACK_TIMEOUT_MS = 8000;
export const PACK_FILE_NAME = "d2s-asset-pack.zip";

const MB = 1024 * 1024;
const CODE_RE = new RegExp(`^[${SYNC_CODE_ALPHABET}]{${SYNC_CODE_LENGTH}}$`);

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Uppercase + trim a room code as typed or received from a URL. */
export function normalizeRoomCode(value) {
  return String(value ?? "").trim().toUpperCase();
}

/** True for a canonical 6-character signaling room code. */
export function isValidRoomCode(value) {
  return CODE_RE.test(normalizeRoomCode(value));
}

/**
 * Parse sync page URL params.
 *
 * Routing rules:
 *   - `mode=send` wins -> send mode (room ignored).
 *   - `mode=receive` -> receive mode; picks up `sync` as the room when valid.
 *   - `sync` present (even empty/invalid) -> receive mode automatically, so
 *     scanning a share link never requires a tap or login.
 *   - nothing -> send mode (desktop default).
 *
 * @param {string|URLSearchParams} [search]
 * @returns {{mode: "send"|"receive", room: string|null, sync: string|null,
 *   error: "invalid-code"|null, modeParam: string|null}}
 */
export function parseSyncParams(search = "") {
  const params =
    search instanceof URLSearchParams
      ? search
      : new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  const modeParam = params.get("mode");
  const rawSync = params.get("sync");
  const sync = rawSync === null ? null : String(rawSync).trim();

  let mode;
  if (modeParam === "send") mode = "send";
  else if (modeParam === "receive") mode = "receive";
  else if (sync !== null) mode = "receive";
  else mode = "send";

  const validRoom = sync !== null && isValidRoomCode(sync);
  const room = mode === "receive" && validRoom ? normalizeRoomCode(sync) : null;
  let error = null;
  if (mode === "receive" && sync !== null && !validRoom) error = "invalid-code";
  return { mode, room, sync, error, modeParam };
}

/**
 * True when the browser can ask for microphone permission. On Chromium,
 * granting audio-capture permission stops mDNS obfuscation of host ICE
 * candidates so Android Chrome (no mDNS resolver) can reach this device on LAN.
 * The captured audio is stopped immediately and never sent anywhere.
 * @param {Navigator|object} [nav]
 * @returns {boolean}
 */
export function lanPermissionSupported(nav = globalThis.navigator) {
  return Boolean(nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function");
}

/**
 * True when the page was opened as the focused Play on Mobile entry
 * (`?mode=send&from=play` or `?from=play`), never for receive links.
 * @param {string|URLSearchParams} [search]
 * @returns {boolean}
 */
export function isPlayOnMobileEntry(search = "") {
  const params =
    search instanceof URLSearchParams
      ? search
      : new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  return parseSyncParams(params).mode === "send" && params.get("from") === "play";
}

/** Share URL encoded into the QR: `${origin}/play/?sync=<roomId>`. */
export function syncShareUrl(origin, roomId) {
  const base = String(origin ?? "").replace(/\/+$/, "");
  return `${base}/play/?sync=${encodeURIComponent(normalizeRoomCode(roomId))}`;
}

/** API base from window.__d2ApiBase (defaults to same-origin ""). */
export function resolveApiBase(win = globalThis) {
  const base = win && typeof win.__d2ApiBase === "string" ? win.__d2ApiBase : "";
  return base.replace(/\/+$/, "");
}

/**
 * Signaling websocket URL: window.__d2SignalUrl, else derived from
 * window.__d2ApiBase (`wss://<api-host>/ws-signal`), else same-origin
 * `ws(s)://<location.host>/ws-signal` (dev server).
 */
export function resolveSignalUrl({ signalUrl, apiBase, location: loc } = {}) {
  if (typeof signalUrl === "string" && signalUrl.trim()) return signalUrl.trim();
  if (typeof apiBase === "string" && apiBase.trim()) {
    try {
      const url = new URL(apiBase.trim());
      const proto = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
      return `${proto}//${url.host}/ws-signal`;
    } catch {
      // Fall through to same-origin when the configured base is malformed.
    }
  }
  const protocol = loc && loc.protocol ? loc.protocol : "http:";
  const host = loc && loc.host ? loc.host : "localhost";
  return `${protocol === "https:" ? "wss:" : "ws:"}//${host}/ws-signal`;
}

/** Format a byte count as megabytes with one decimal place (1 MB = 1024^2 B). */
export function formatMB(bytes) {
  const value = typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  return `${(value / MB).toFixed(1)} MB`;
}

/** Whole-number progress percent in [0, 100]. */
export function progressPercent(bytes, total) {
  const b = typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const t = typeof total === "number" && Number.isFinite(total) && total > 0 ? total : 0;
  if (t === 0) return 0;
  if (b >= t) return 100;
  const pct = Math.floor((b / t) * 100);
  return Math.max(0, Math.min(99, pct));
}

/** e.g. "Sending 1.5 MB / 20.0 MB (7%)" or "Receiving ...". */
export function formatProgress({ direction = "send", bytes = 0, total = 0 } = {}) {
  const verb = direction === "receive" ? "Receiving" : "Sending";
  const safeBytes = typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const safeTotal = typeof total === "number" && Number.isFinite(total) && total > 0 ? total : 0;
  return `${verb} ${formatMB(safeBytes)} / ${formatMB(safeTotal)} (${progressPercent(safeBytes, safeTotal)}%)`;
}

/**
 * Decide whether a pack fits in the storage estimate.
 * Unknown/missing estimates are allowed (the import catches QuotaExceededError
 * itself); a known estimate is refused when available space < required bytes.
 *
 * @param {{quota?: number, usage?: number}|null|undefined} estimate
 * @param {number} totalBytes
 * @returns {{ok: boolean, known: boolean, required: number|null,
 *   available: number|null, shortfall: number, reason: "quota"|null}}
 */
export function quotaDecision(estimate, totalBytes) {
  const required =
    typeof totalBytes === "number" && Number.isFinite(totalBytes) && totalBytes >= 0
      ? Math.ceil(totalBytes)
      : null;
  const quota = estimate && typeof estimate === "object" ? Number(estimate.quota) : NaN;
  const usage = estimate && typeof estimate === "object" ? Number(estimate.usage) : NaN;
  if (
    required === null ||
    !Number.isFinite(quota) ||
    quota <= 0 ||
    !Number.isFinite(usage) ||
    usage < 0
  ) {
    return { ok: true, known: false, required, available: null, shortfall: 0, reason: null };
  }
  const available = Math.max(0, quota - usage);
  if (available >= required) {
    return { ok: true, known: true, required, available, shortfall: 0, reason: null };
  }
  return {
    ok: false,
    known: true,
    required,
    available,
    shortfall: required - available,
    reason: "quota",
  };
}

/** Read navigator.storage.estimate() defensively; null when unavailable. */
export async function readStorageEstimate(storage = globalThis.navigator?.storage) {
  try {
    if (storage && typeof storage.estimate === "function") {
      const value = await storage.estimate();
      return value && typeof value === "object" ? value : null;
    }
  } catch {
    // No estimate: allow the transfer and catch QuotaExceededError on import.
  }
  return null;
}

/** Quota check helper combining estimate() + quotaDecision(). */
export async function checkQuota(totalBytes, { storage } = {}) {
  const storageObj = storage === undefined ? globalThis.navigator?.storage : storage;
  const estimate = await readStorageEstimate(storageObj);
  return quotaDecision(estimate, totalBytes);
}

/** True when an error is/contains a storage quota failure. */
export function isQuotaError(error) {
  if (!error) return false;
  const name = typeof error === "object" && error.name ? String(error.name) : "";
  const message = typeof error === "string" ? error : String(error.message ?? "");
  return /quota/i.test(name) || /quota/i.test(message);
}

/** Human-readable quota refusal shared by the worker gate and the UI. */
export function quotaFailureMessage(decision) {
  const need = formatMB(decision?.required ?? 0);
  const have = formatMB(decision?.available ?? 0);
  return `Not enough storage space: this pack needs ${need} but only ${have} is available (QuotaExceededError). Free up space on this device and try again.`;
}

/** True when the page is running as an installed/standalone app. */
export function isStandalone(win = globalThis) {
  try {
    if (win && typeof win.matchMedia === "function") {
      if (win.matchMedia("(display-mode: standalone)").matches) return true;
    }
  } catch {
    // ignore
  }
  return Boolean(win && win.navigator && win.navigator.standalone === true);
}

/** Add-to-home-screen instructions for the current platform. */
export function addHomeSteps(win = globalThis) {
  const ua = String(win?.navigator?.userAgent ?? "").toLowerCase();
  const platform = String(win?.navigator?.platform ?? "").toLowerCase();
  const touchPoints = Number(win?.navigator?.maxTouchPoints ?? 0);
  const isIOS = /iphone|ipad|ipod/.test(ua) || (platform === "macintel" && touchPoints > 1);
  const isAndroid = /android/.test(ua);
  if (isIOS) {
    return [
      "Tap the Share button in Safari's toolbar.",
      "Choose “Add to Home Screen”, then tap “Add”.",
      "Open D2 Survivors from your Home Screen.",
    ];
  }
  if (isAndroid) {
    return [
      "Open the browser menu (⋮).",
      "Tap “Add to Home screen” or “Install app”.",
      "Open D2 Survivors from your Home Screen.",
    ];
  }
  return [
    "Open your browser's menu.",
    "Choose “Install app” or “Add to Home screen”.",
    "Open D2 Survivors from your Home Screen.",
  ];
}

// ---------------------------------------------------------------------------
// Quota-gated pack worker proxy (used by receiveAssets via workerFactory)
// ---------------------------------------------------------------------------

/**
 * Worker-like proxy that intercepts `import-begin{totalBytes}`, runs the quota
 * check before creating/forwarding to the real asset-pack worker, and emits a
 * synthetic `error` message when the pack cannot fit.
 */
export class QuotaGateWorker {
  constructor({ root, createWorker, quotaCheck, onDecision } = {}) {
    if (typeof createWorker !== "function") {
      throw new TypeError("QuotaGateWorker: createWorker must be a function");
    }
    this.root = root;
    this._createWorker = createWorker;
    this._quotaCheck =
      typeof quotaCheck === "function" ? quotaCheck : (total) => checkQuota(total);
    this._onDecision = typeof onDecision === "function" ? onDecision : null;
    this._listeners = new Set();
    this._pending = [];
    this._started = false;
    this._closed = false;
    this._real = null;
    this.decision = null;
  }

  addEventListener(type, fn) {
    if (type === "message" && typeof fn === "function") this._listeners.add(fn);
  }

  removeEventListener(type, fn) {
    if (type === "message") this._listeners.delete(fn);
  }

  _emit(data) {
    for (const fn of [...this._listeners]) {
      try {
        fn({ data });
      } catch {
        // Listener errors are isolated.
      }
    }
  }

  postMessage(message, transfer) {
    if (this._closed) return;
    if (this._real) {
      this._forward(message, transfer);
      return;
    }
    if (!this._started && message && message.type === "import-begin") {
      this._started = true;
      this._pending.push([message, transfer]);
      this._begin(message);
      return;
    }
    this._pending.push([message, transfer]);
  }

  async _begin(message) {
    let decision;
    try {
      decision = await this._quotaCheck(message.totalBytes);
    } catch {
      decision = quotaDecision(null, message.totalBytes);
    }
    if (!decision || typeof decision !== "object") {
      decision = quotaDecision(null, message.totalBytes);
    }
    this.decision = decision;
    if (this._closed) return;
    try {
      if (this._onDecision) this._onDecision(decision);
    } catch {
      // UI callback errors are isolated.
    }
    if (!decision.ok) {
      this._pending = [];
      this._closed = true;
      this._emit({ type: "error", message: quotaFailureMessage(decision) });
      return;
    }
    let real;
    try {
      real = this._createWorker();
    } catch (err) {
      this._pending = [];
      this._closed = true;
      this._emit({ type: "error", message: String(err?.message ?? err) });
      return;
    }
    if (!real || typeof real.postMessage !== "function") {
      this._pending = [];
      this._closed = true;
      this._emit({ type: "error", message: "QuotaGateWorker: createWorker did not return a worker" });
      return;
    }
    this._real = real;
    if (typeof real.addEventListener === "function") {
      real.addEventListener("message", (event) => {
        if (this._closed) return;
        const data = event && typeof event === "object" && "data" in event ? event.data : event;
        this._emit(data);
      });
      real.addEventListener("error", (event) => {
        if (this._closed) return;
        this._emit({ type: "error", message: event?.message || "asset-pack worker error" });
      });
    } else {
      real.onmessage = (event) => {
        if (this._closed) return;
        const data = event && typeof event === "object" && "data" in event ? event.data : event;
        this._emit(data);
      };
      real.onerror = (event) => {
        if (this._closed) return;
        this._emit({ type: "error", message: event?.message || "asset-pack worker error" });
      };
    }
    const queued = this._pending;
    this._pending = [];
    for (const [msg, transfer] of queued) this._forward(msg, transfer);
  }

  _forward(message, transfer) {
    if (!this._real || this._closed) return;
    try {
      if (transfer && transfer.length) this._real.postMessage(message, transfer);
      else this._real.postMessage(message);
    } catch (err) {
      this._emit({ type: "error", message: String(err?.message ?? err) });
    }
  }

  terminate() {
    this._closed = true;
    this._pending = [];
    this._listeners.clear();
    const real = this._real;
    this._real = null;
    try {
      if (real && typeof real.terminate === "function") real.terminate();
    } catch {
      // ignore
    }
  }
}

// ---------------------------------------------------------------------------
// Manual .zip import through the asset-pack worker
// ---------------------------------------------------------------------------

/**
 * Feed a .zip File/Blob through the asset-pack module worker import protocol:
 * import-begin{totalBytes} -> import-chunk{data}* -> import-end, resolving on
 * pack-done{manifestHash} and forwarding progress{bytes,total} events.
 *
 * @param {object} opts
 * @param {{size?: number, stream: () => ReadableStream}} opts.file
 * @param {() => any} [opts.createWorker]
 * @param {(event: {direction: "receive", bytes: number, total: number}) => void} [opts.onProgress]
 * @returns {Promise<{manifestHash: string}>}
 */
export function importZipFile({ file, createWorker, onProgress, signal } = {}) {
  if (!file || typeof file.stream !== "function") {
    return Promise.reject(new TypeError("importZipFile: file must expose stream()"));
  }
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = typeof createWorker === "function" ? createWorker() : defaultPackWorker();
    } catch (err) {
      reject(err);
      return;
    }
    if (!worker || typeof worker.postMessage !== "function") {
      reject(new Error("importZipFile: createWorker did not return a worker"));
      return;
    }
    let settled = false;
    let reader = null;
    let abortRequested = false;
    let abortTimer = null;
    let abortListener = null;
    const abortError = () => {
      const err = new Error("importZipFile: cancelled");
      err.name = "AbortError";
      return err;
    };
    const cleanup = () => {
      if (abortTimer !== null) {
        clearTimeout(abortTimer);
        abortTimer = null;
      }
      if (
        abortListener &&
        signal &&
        typeof signal.removeEventListener === "function"
      ) {
        try {
          signal.removeEventListener("abort", abortListener);
        } catch {
          // ignore
        }
      }
      abortListener = null;
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (reader) {
        try {
          const cancelled = reader.cancel();
          if (cancelled && typeof cancelled.catch === "function") cancelled.catch(() => {});
        } catch {
          // Reader may already be closed/errored.
        }
      }
      try {
        if (typeof worker.terminate === "function") worker.terminate();
      } catch {
        // ignore
      }
      fn(value);
    };
    const handleError = (event) => {
      if (abortRequested) {
        finish(reject, abortError());
        return;
      }
      const message =
        event && typeof event === "object" && event.message
          ? String(event.message)
          : "asset-pack worker failed to load or crashed";
      finish(reject, new Error(message));
    };
    const handleMessage = (event) => {
      const msg = event && typeof event === "object" && "data" in event ? event.data : event;
      if (!msg || typeof msg !== "object") return;
      if (abortRequested) {
        if (msg.type === "error" || msg.type === "pack-done") {
          finish(reject, abortError());
        }
        return;
      }
      if (msg.type === "progress") {
        try {
          if (onProgress) {
            onProgress({ direction: "receive", bytes: msg.bytes, total: msg.total });
          }
        } catch {
          // UI callback errors are isolated.
        }
      } else if (msg.type === "pack-done") {
        finish(resolve, { manifestHash: msg.manifestHash });
      } else if (msg.type === "error") {
        finish(reject, new Error(msg.message || "asset-pack import failed"));
      }
    };
    const requestAbort = () => {
      if (settled || abortRequested) return;
      abortRequested = true;
      if (reader) {
        try {
          const cancelled = reader.cancel();
          if (cancelled && typeof cancelled.catch === "function") cancelled.catch(() => {});
        } catch {
          // ignore
        }
      }
      // Ask the worker to cancel the active import so it removes its
      // unactivated generation before we terminate it.
      let postedCancel = false;
      try {
        worker.postMessage({ type: "cancel" });
        postedCancel = true;
      } catch {
        postedCancel = false;
      }
      if (!postedCancel) {
        finish(reject, abortError());
        return;
      }
      abortTimer = setTimeout(() => {
        if (!settled) finish(reject, abortError());
      }, 1500);
      if (abortTimer && typeof abortTimer.unref === "function") abortTimer.unref();
    };
    if (typeof worker.addEventListener === "function") {
      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
    } else {
      worker.onmessage = handleMessage;
      worker.onerror = handleError;
    }
    if (signal) {
      if (signal.aborted) {
        requestAbort();
        return;
      }
      if (typeof signal.addEventListener === "function") {
        abortListener = requestAbort;
        signal.addEventListener("abort", requestAbort, { once: true });
      }
    }
    const size =
      typeof file.size === "number" && Number.isFinite(file.size) && file.size >= 0
        ? Math.floor(file.size)
        : 0;
    try {
      worker.postMessage({ type: "import-begin", totalBytes: size });
    } catch (err) {
      finish(reject, err);
      return;
    }
    (async () => {
      try {
        const stream = file.stream();
        if (!stream || typeof stream.getReader !== "function") {
          throw new TypeError("importZipFile: file.stream() did not return a ReadableStream");
        }
        reader = stream.getReader();
        let chunks = 0;
        for (;;) {
          if (settled || abortRequested) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            return;
          }
          const { value, done } = await reader.read();
          if (settled || abortRequested) return;
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          const bytes =
            value instanceof Uint8Array
              ? value.slice()
              : new Uint8Array(value.buffer ?? value, value.byteOffset ?? 0, value.byteLength).slice();
          worker.postMessage({ type: "import-chunk", data: bytes.buffer }, [bytes.buffer]);
          chunks++;
          if (chunks % 32 === 0) await yieldToEventLoop();
        }
        if (!settled && !abortRequested) worker.postMessage({ type: "import-end" });
      } catch (err) {
        try {
          if (reader) await reader.cancel();
        } catch {
          // ignore
        }
        if (abortRequested) finish(reject, abortError());
        else finish(reject, err);
      }
    })();
  });
}

function defaultSaveBlob({ parts, fileName }) {
  const blob = new Blob(parts, { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Export the active OPFS generation through the pack worker and save it as a
 * .zip. Streams chunks directly to the File System Access writable when
 * `showSaveFilePicker` is available (no full parts array); falls back to a
 * Blob download only when the picker is unavailable.
 *
 * @param {object} [options]
 * @param {() => any} [options.createWorker]
 * @param {Function|null} [options.showSaveFilePicker]
 * @param {(event: {bytes:number,total:number|null}) => void} [options.onProgress]
 * @param {(parts: ArrayBuffer[], bytes: number, totalBytes: number, fileName: string) => void} [options.saveBlob]
 * @param {string} [options.fileName]
 * @param {object} [options.pickerOptions]
 * @returns {Promise<{saved:boolean, cancelled?:boolean, method?:string, bytes:number, totalBytes?:number}>}
 */
export async function downloadPackFile(options = {}) {
  const {
    createWorker = defaultPackWorker,
    onProgress,
    fileName = PACK_FILE_NAME,
    pickerOptions,
  } = options;
  const report = (event) => {
    if (typeof onProgress !== "function") return;
    try {
      onProgress(event);
    } catch {
      // UI callback errors are isolated.
    }
  };
  const picker = Object.prototype.hasOwnProperty.call(options, "showSaveFilePicker")
    ? options.showSaveFilePicker
    : typeof globalThis.showSaveFilePicker === "function"
      ? globalThis.showSaveFilePicker
      : null;
  const saveBlob =
    typeof options.saveBlob === "function" ? options.saveBlob : defaultSaveBlob;

  let writable = null;
  if (typeof picker === "function") {
    let handle;
    try {
      handle = await Reflect.apply(picker, globalThis, [
        {
          suggestedName: fileName,
          types: [
            {
              description: "D2 Survivors asset pack",
              accept: { "application/zip": [".zip"] },
            },
          ],
          ...(pickerOptions && typeof pickerOptions === "object" ? pickerOptions : {}),
        },
      ]);
    } catch (err) {
      if (err && (err.name === "AbortError" || err.code === "AbortError")) {
        return { saved: false, cancelled: true, method: "file", bytes: 0 };
      }
      throw err;
    }
    if (!handle || typeof handle.createWritable !== "function") {
      throw new Error("downloadPackFile: file picker did not return a writable handle");
    }
    writable = await handle.createWritable();
  }

  let worker;
  try {
    worker = typeof createWorker === "function" ? createWorker() : defaultPackWorker();
  } catch (err) {
    if (writable) {
      try {
        if (typeof writable.abort === "function") await writable.abort();
        else if (typeof writable.close === "function") await writable.close();
      } catch {
        // ignore
      }
    }
    throw err;
  }
  if (!worker || typeof worker.postMessage !== "function") {
    if (writable) {
      try {
        if (typeof writable.abort === "function") await writable.abort();
      } catch {
        // ignore
      }
    }
    throw new Error("downloadPackFile: createWorker did not return a worker");
  }

  return await new Promise((resolve, reject) => {
    let settled = false;
    let bytes = 0;
    let writeError = null;
    let writeChain = Promise.resolve();
    const parts = writable ? null : [];
    const cleanup = () => {
      try {
        if (typeof worker.terminate === "function") worker.terminate();
      } catch {
        // ignore
      }
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      const abortOrClose = async () => {
        if (!writable) return;
        try {
          if (typeof writable.abort === "function") await writable.abort();
          else if (typeof writable.close === "function") await writable.close();
        } catch {
          // ignore
        }
      };
      abortOrClose().then(
        () => reject(err),
        () => reject(err),
      );
    };
    const handleError = (event) => {
      const message =
        event && typeof event === "object" && event.message
          ? String(event.message)
          : "asset-pack worker failed to load or crashed";
      fail(new Error(message));
    };
    const handleMessage = (event) => {
      const msg = event && typeof event === "object" && "data" in event ? event.data : event;
      if (!msg || typeof msg !== "object" || settled) return;
      if (msg.type === "chunk") {
        const data = msg.data;
        const length =
          data && typeof data.byteLength === "number"
            ? data.byteLength
            : data && typeof data.length === "number"
              ? data.length
              : 0;
        bytes += length;
        if (writable) {
          writeChain = writeChain
            .then(() => writable.write(new Uint8Array(data)))
            .catch((err) => {
              writeError = writeError ?? err;
              fail(writeError);
            });
        } else {
          parts.push(data);
        }
        report({ bytes, total: null });
      } else if (msg.type === "export-done") {
        const totalBytes = typeof msg.totalBytes === "number" ? msg.totalBytes : bytes;
        writeChain
          .then(async () => {
            if (settled || writeError) return;
            if (writable) {
              await writable.close();
            } else {
              await saveBlob({ parts, bytes, totalBytes, fileName });
            }
            if (settled) return;
            settled = true;
            cleanup();
            report({ bytes, total: totalBytes });
            resolve({ saved: true, method: writable ? "file" : "blob", bytes, totalBytes });
          })
          .catch((err) => fail(err));
      } else if (msg.type === "error") {
        fail(new Error(msg.message || "asset-pack export failed"));
      }
    };
    if (typeof worker.addEventListener === "function") {
      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
    } else {
      worker.onmessage = handleMessage;
      worker.onerror = handleError;
    }
    try {
      worker.postMessage({ type: "export-start" });
    } catch (err) {
      fail(err);
    }
  });
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// ---------------------------------------------------------------------------
// Browser wiring
// ---------------------------------------------------------------------------

function defaultPackWorker() {
  if (typeof Worker !== "function") {
    throw new Error("Web Workers are unavailable in this browser");
  }
  return new Worker(new URL("./asset-pack.worker.js", import.meta.url), { type: "module" });
}

function signalUrl() {
  return resolveSignalUrl({
    signalUrl: globalThis.__d2SignalUrl,
    apiBase: globalThis.__d2ApiBase,
    location: globalThis.location,
  });
}

async function getOpfsRoot() {
  const storage = globalThis.navigator?.storage;
  if (!storage || typeof storage.getDirectory !== "function") {
    throw new Error(
      "Local storage (OPFS) is unavailable. Open this page in a modern browser over HTTPS or localhost.",
    );
  }
  return await storage.getDirectory();
}

function startSyncPage() {
  const $ = (id) => document.getElementById(id);
  const els = {
    pageTitle: $("page-title"),
    pageSub: $("page-sub"),
    modeTabs: $("mode-tabs"),
    backToGame: $("back-to-game"),
    tabSend: $("tab-send"),
    tabReceive: $("tab-receive"),
    panelSend: $("panel-send"),
    panelReceive: $("panel-receive"),
    sendStartCard: $("send-start-card"),
    sendCard: $("send-card"),
    startSend: $("start-send"),
    startSendAnyway: $("start-send-anyway"),
    startSendStatus: $("send-start-status"),
    sendState: $("send-state-text"),
    sendProgress: $("send-progress"),
    sendBar: $("send-bar"),
    sendRoom: $("send-room"),
    qr: $("qr"),
    roomCode: $("room-code"),
    shareUrl: $("share-url"),
    copyLink: $("copy-link"),
    sendNewCode: $("send-new-code"),
    sendWarning: $("send-warning"),
    downloadZip: $("download-zip"),
    downloadStatus: $("download-status"),
    receiveState: $("receive-state-text"),
    receiveProgress: $("receive-progress"),
    receiveBar: $("receive-bar"),
    receiveMessage: $("receive-message"),
    receiveFallbackNote: $("receive-fallback-note"),
    addHome: $("add-home"),
    addHomeSteps: $("add-home-steps"),
    continueGame: $("continue-game"),
    manualForm: $("manual-code-form"),
    manualCode: $("manual-code"),
    manualError: $("manual-code-error"),
    zipInput: $("zip-input"),
    zipStatus: $("zip-status"),
  };

  const state = {
    mode: "send",
    send: {
      attempt: 0,
      ws: null,
      controller: null,
      roomId: null,
      shareUrl: null,
      phase: "idle",
      fallbackReason: null,
      hintTimer: null,
      expiryTimer: null,
      exporting: false,
      started: false,
      starting: false,
    },
    receive: {
      attempt: 0,
      ws: null,
      controller: null,
      importController: null,
      connected: false,
      packDone: false,
      fallbackTimer: null,
      totalBytes: 0,
      importing: false,
    },
    staging: createStagingStore(),
  };

  // Focused Play on Mobile entry: same QR sender without the generic transfer
  // chrome. Receive links (including ?sync=...&from=play) are never focused.
  const playOnMobile = isPlayOnMobileEntry(location.search);
  if (playOnMobile) {
    document.body?.classList.add("from-play");
    document.title = "D2 Survivors — Play on Mobile";
    if (els.pageTitle) els.pageTitle.textContent = "Play on Mobile";
    if (els.pageSub) {
      els.pageSub.textContent =
        "Both devices must be connected to the same Wi-Fi network. Scan the QR code with your phone to send the game files directly — nothing is uploaded to a server. Different networks, guest Wi-Fi/client isolation, or VPNs won't work; use Download .zip instead.";
    }
    if (els.modeTabs) els.modeTabs.hidden = true;
    if (els.backToGame) els.backToGame.hidden = false;
  }

  // --- small DOM helpers ---------------------------------------------------
  const setBar = (bar, pct) => {
    const value = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
    if (bar) bar.style.width = `${value}%`;
    const track = bar?.parentElement;
    if (track) track.setAttribute("aria-valuenow", String(value));
  };
  const showTrack = (track) => {
    if (track) track.hidden = false;
  };
  const setStatus = (el, text, tone = "") => {
    if (!el) return;
    el.textContent = text;
    if (tone) el.dataset.tone = tone;
    else delete el.dataset.tone;
  };
  const setMsg = (el, text, tone = "") => {
    if (!el) return;
    el.textContent = text;
    if (tone) el.dataset.tone = tone;
    else delete el.dataset.tone;
  };
  const setSendStatus = (text, tone) => setStatus(els.sendState, text, tone);
  const setReceiveStatus = (text, tone) => setStatus(els.receiveState, text, tone);
  const setSendWarning = (text) => {
    if (!els.sendWarning) return;
    els.sendWarning.textContent = text || "";
    els.sendWarning.hidden = !text;
  };
  const setReceiveFallback = (text) => {
    if (!els.receiveFallbackNote) return;
    els.receiveFallbackNote.textContent = text || "";
    els.receiveFallbackNote.hidden = !text;
  };

  // Chromium hides host ICE candidates behind mDNS .local names unless the
  // page has microphone/camera permission; Android Chrome cannot resolve mDNS.
  // Ask for audio permission on an explicit click, stop the stream immediately,
  // then create the room with raw LAN host candidates.
  const requestLanAddressPermission = async () => {
    const media = globalThis.navigator?.mediaDevices;
    if (!media || typeof media.getUserMedia !== "function") {
      return { granted: false, supported: false };
    }
    try {
      const stream = await media.getUserMedia({ audio: true });
      try {
        for (const track of stream?.getTracks?.() ?? []) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
      return { granted: true, supported: true };
    } catch (error) {
      return { granted: false, supported: true, error };
    }
  };
  const showSendStart = () => {
    if (els.sendCard) els.sendCard.hidden = true;
    if (els.sendStartCard) els.sendStartCard.hidden = false;
  };
  const showSendCard = () => {
    if (els.sendStartCard) els.sendStartCard.hidden = true;
    if (els.sendCard) els.sendCard.hidden = false;
  };

  // --- QR rendering --------------------------------------------------------
  const renderQr = (text) => {
    const canvas = els.qr;
    if (!canvas) return;
    const make = globalThis.qrcode;
    if (typeof make !== "function") {
      setSendWarning("QR library unavailable — copy the link or enter the code manually.");
      return;
    }
    const qr = make(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const quiet = 4;
    const cell = Math.max(2, Math.floor(260 / (count + quiet * 2)));
    const size = (count + quiet * 2) * cell;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    canvas.setAttribute("aria-label", `Pairing QR code for ${text}`);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000000";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) {
          ctx.fillRect(
            (col + quiet) * cell * dpr,
            (row + quiet) * cell * dpr,
            cell * dpr,
            cell * dpr,
          );
        }
      }
    }
  };

  // --- send flow -----------------------------------------------------------
  const clearSendTimers = () => {
    if (state.send.hintTimer !== null) {
      clearTimeout(state.send.hintTimer);
      state.send.hintTimer = null;
    }
    if (state.send.expiryTimer !== null) {
      clearTimeout(state.send.expiryTimer);
      state.send.expiryTimer = null;
    }
  };

  const updateSendControls = () => {
    const busy = state.send.phase === "connected" || state.send.phase === "sending";
    if (els.sendNewCode) {
      els.sendNewCode.disabled = busy;
      els.sendNewCode.textContent = state.send.phase === "waiting" ? "New code" : "Create code";
    }
  };

  const cancelSend = () => {
    try {
      state.send.controller?.abort();
    } catch {
      // ignore
    }
    state.send.controller = null;
    try {
      if (state.send.ws) state.send.ws.close();
    } catch {
      // ignore
    }
    state.send.ws = null;
  };

  const resetSend = () => {
    state.send.attempt++;
    clearSendTimers();
    cancelSend();
    state.send.roomId = null;
    state.send.shareUrl = null;
    state.send.phase = "idle";
    state.send.fallbackReason = null;
    if (els.sendRoom) els.sendRoom.hidden = true;
    if (els.sendProgress) els.sendProgress.hidden = true;
    setBar(els.sendBar, 0);
    setSendWarning("");
    updateSendControls();
    return state.send.attempt;
  };

  const showSendFallbackHint = (reason) => {
    const why = reason ? ` (${reason})` : "";
    setSendWarning(
      `Direct transfer didn't connect${why}. Both devices must be connected to the same Wi-Fi network — different networks, guest Wi-Fi/client isolation, or VPNs won't work. On Chrome, allow microphone access for this site once so this device can share its Wi-Fi address with the other device, then create a new code. Or download the .zip Pack and open it on the other device.`,
    );
  };

  const handleSendProgress = (event, attempt) => {
    if (attempt !== state.send.attempt || !event || typeof event !== "object") return;
    if (event.type === "state") {
      if (event.state === "connecting") {
        setSendStatus("Connecting to the other device…", "info");
      } else if (event.state === "connected") {
        setSendStatus("Connected. Preparing to send…", "info");
      } else if (event.state === "ready") {
        state.send.phase = "sending";
        updateSendControls();
        showTrack(els.sendProgress);
        setSendStatus(formatProgress({ direction: "send", bytes: 0, total: 0 }), "info");
      } else if (event.state === "eof") {
        setSendStatus("Finishing transfer…", "info");
      }
    } else if (event.type === "progress" && event.direction === "send") {
      state.send.phase = "sending";
      updateSendControls();
      showTrack(els.sendProgress);
      setBar(els.sendBar, progressPercent(event.bytes, event.total));
      setSendStatus(
        formatProgress({ direction: "send", bytes: event.bytes, total: event.total }),
        "info",
      );
    } else if (event.type === "fallback") {
      state.send.fallbackReason = event.reason || null;
    } else if (event.type === "warning") {
      setSendWarning(event.message || "Transfer warning");
    }
  };

  const onPeerJoined = async (attempt, ws) => {
    if (attempt !== state.send.attempt || state.send.phase !== "waiting") return;
    clearSendTimers();
    state.send.phase = "connected";
    updateSendControls();
    setSendStatus("Device connected — preparing the pack…", "info");
    let root;
    try {
      root = await getOpfsRoot();
    } catch (err) {
      if (attempt !== state.send.attempt) return;
      state.send.phase = "error";
      updateSendControls();
      setSendStatus(`Transfer failed: ${err?.message ?? err}`, "error");
      showSendFallbackHint();
      return;
    }
    if (attempt !== state.send.attempt) return;
    try {
      const controller = state.send.controller;
      const result = await sendAssets({
        ws,
        root,
        signal: controller?.signal,
        onProgress: (event) => handleSendProgress(event, attempt),
      });
      if (attempt !== state.send.attempt) return;
      if (result && result.cancelled) return;
      if (result && result.done) {
        state.send.phase = "done";
        updateSendControls();
        showTrack(els.sendProgress);
        setBar(els.sendBar, 100);
        setSendStatus(
          playOnMobile
            ? "Pack sent! Your phone is importing it — follow the steps there."
            : "Pack sent! The other device is importing it.",
          "ok",
        );
        setSendWarning("");
      } else {
        state.send.phase = "fallback";
        updateSendControls();
        setSendStatus("Direct transfer didn't finish.", "warn");
        showSendFallbackHint(state.send.fallbackReason);
      }
    } catch (err) {
      if (attempt !== state.send.attempt) return;
      state.send.phase = "error";
      updateSendControls();
      const message = err?.message ?? String(err);
      setSendStatus(`Transfer failed: ${message}`, "error");
      if (/no active generation/i.test(message)) {
        setSendWarning(
          "This device has no extracted assets yet. Run setup first at /setup.html, then come back to send.",
        );
      } else {
        showSendFallbackHint();
      }
    }
  };

  const startSendRoom = async () => {
    const attempt = resetSend();
    state.send.controller = new AbortController();
    state.send.phase = "waiting";
    updateSendControls();
    setSendStatus("Connecting to the sync service…", "info");
    let ws;
    try {
      ws = connectSignaling(signalUrl());
    } catch (err) {
      state.send.phase = "error";
      updateSendControls();
      setSendStatus(`Couldn't connect to the sync service (${err?.message ?? err}).`, "error");
      showSendFallbackHint();
      return;
    }
    state.send.ws = ws;
    ws.onMessage((msg) => {
      if (attempt !== state.send.attempt) return;
      if (msg && msg.type === "PEER_JOINED") onPeerJoined(attempt, ws);
    });
    try {
      const { roomId, expiresAt } = await ws.createRoom();
      if (attempt !== state.send.attempt) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      state.send.roomId = roomId;
      const url = syncShareUrl(location.origin, roomId);
      state.send.shareUrl = url;
      if (els.roomCode) els.roomCode.textContent = roomId;
      if (els.shareUrl) els.shareUrl.textContent = url;
      if (els.sendRoom) els.sendRoom.hidden = false;
      renderQr(url);
      setSendStatus(
        playOnMobile
          ? "Waiting for your phone to scan the QR code. Both devices must be connected to the same Wi-Fi network."
          : "Waiting for the other device to scan the code or enter it. Both devices must be connected to the same Wi-Fi network.",
        "info",
      );
      state.send.hintTimer = setTimeout(() => {
        if (attempt !== state.send.attempt || state.send.phase !== "waiting") return;
        setSendWarning(
          "Still waiting after 8 seconds? Both devices must be connected to the same Wi-Fi network — different networks, guest Wi-Fi/client isolation, or VPNs won't work. If it still doesn't connect, allow microphone access for this site and create a new code, or download the .zip Pack below and move it to the other device instead.",
        );
      }, SYNC_FALLBACK_TIMEOUT_MS);
      const ttl = Number(expiresAt) - Date.now();
      if (Number.isFinite(ttl) && ttl > 0) {
        state.send.expiryTimer = setTimeout(() => {
          if (attempt !== state.send.attempt || state.send.phase !== "waiting") return;
          setSendStatus(
            "This code has expired. Create a new code to try again — or download the .zip Pack.",
            "warn",
          );
        }, ttl + 250);
      }
    } catch (err) {
      if (attempt !== state.send.attempt) return;
      try {
        ws.close();
      } catch {
        // ignore
      }
      state.send.phase = "error";
      updateSendControls();
      setSendStatus(`Couldn't create a pairing code (${err?.message ?? err}).`, "error");
      showSendFallbackHint();
    }
  };

  // Export the active OPFS generation through the pack worker and download it
  // as a .zip. Streams directly to a File System Access writable when the
  // picker is available; falls back to a Blob download otherwise.
  const downloadPack = () => {
    if (state.send.exporting) return;
    state.send.exporting = true;
    if (els.downloadZip) els.downloadZip.disabled = true;
    setMsg(els.downloadStatus, "Preparing .zip Pack…");
    const finish = () => {
      state.send.exporting = false;
      if (els.downloadZip) els.downloadZip.disabled = false;
    };
    downloadPackFile({
      createWorker: defaultPackWorker,
      onProgress: ({ bytes }) => {
        setMsg(els.downloadStatus, `Preparing .zip Pack… ${formatMB(bytes)}`);
      },
    })
      .then((result) => {
        if (result && result.cancelled) {
          setMsg(els.downloadStatus, "Download cancelled.");
          return;
        }
        if (result && result.saved) {
          setMsg(
            els.downloadStatus,
            `Saved ${PACK_FILE_NAME} (${formatMB(result.totalBytes ?? result.bytes)}).`,
            "ok",
          );
        }
      })
      .catch((err) => {
        setMsg(els.downloadStatus, `Couldn't download the pack: ${err?.message ?? err}`, "error");
      })
      .finally(finish);
  };

  // --- receive flow --------------------------------------------------------
  const clearReceiveTimers = () => {
    if (state.receive.fallbackTimer !== null) {
      clearTimeout(state.receive.fallbackTimer);
      state.receive.fallbackTimer = null;
    }
  };

  const armReceiveFallbackTimer = (attempt) => {
    clearReceiveTimers();
    state.receive.fallbackTimer = setTimeout(() => {
      state.receive.fallbackTimer = null;
      if (attempt !== state.receive.attempt) return;
      if (state.receive.connected || state.receive.packDone) return;
      setReceiveFallback(
        "Still waiting after 8 seconds. Both devices must be connected to the same Wi-Fi network — different networks, guest Wi-Fi/client isolation, or VPNs won't work. Import the .zip file below or check the code.",
      );
      setMsg(els.zipStatus, "You can import the .zip Pack at any time — no connection needed.");
    }, SYNC_FALLBACK_TIMEOUT_MS);
  };

  const cancelReceive = ({ clearStaging = false } = {}) => {
    state.receive.attempt++;
    clearReceiveTimers();
    try {
      state.receive.controller?.abort();
    } catch {
      // ignore
    }
    state.receive.controller = null;
    try {
      state.receive.importController?.abort();
    } catch {
      // ignore
    }
    state.receive.importController = null;
    if (state.receive.importing) state.receive.importing = false;
    try {
      if (state.receive.ws) state.receive.ws.close();
    } catch {
      // ignore
    }
    state.receive.ws = null;
    state.receive.connected = false;
    if (clearStaging) {
      try {
        clearSyncStaging(state.staging);
      } catch {
        // ignore
      }
    }
    return state.receive.attempt;
  };

  const handleReceiveProgress = (event, attempt) => {
    if (attempt !== state.receive.attempt || !event || typeof event !== "object") return;
    if (event.type === "state") {
      if (event.state === "connected") {
        state.receive.connected = true;
        clearReceiveTimers();
        setReceiveFallback("");
        setReceiveStatus("Connected. Receiving the pack…", "info");
      } else if (event.state === "done") {
        state.receive.connected = true;
        clearReceiveTimers();
        setReceiveFallback("");
        setReceiveStatus("Pack received. Finishing import…", "info");
      }
    } else if (event.type === "meta") {
      state.receive.connected = true;
      clearReceiveTimers();
      setReceiveFallback("");
      state.receive.totalBytes = event.totalBytes;
      showTrack(els.receiveProgress);
      setBar(els.receiveBar, 0);
      setReceiveStatus(
        formatProgress({ direction: "receive", bytes: event.offset ?? 0, total: event.totalBytes }),
        "info",
      );
    } else if (event.type === "progress" && event.direction === "receive") {
      state.receive.connected = true;
      clearReceiveTimers();
      setReceiveFallback("");
      const total = event.total || state.receive.totalBytes;
      showTrack(els.receiveProgress);
      setBar(els.receiveBar, progressPercent(event.bytes, total));
      setReceiveStatus(
        formatProgress({ direction: "receive", bytes: event.bytes, total }),
        "info",
      );
    } else if (event.type === "warning") {
      setMsg(els.receiveMessage, event.message || "Transfer warning", "warn");
    } else if (event.type === "fallback") {
      setReceiveFallback(
        `Direct transfer stopped (${event.reason || "connection failed"}). Both devices must be connected to the same Wi-Fi network; import the .zip file below or ask the other device for a new code.`,
      );
    }
  };

  const makeQuotaWorkerFactory = (attempt) => ({ root }) =>
    new QuotaGateWorker({
      root,
      createWorker: defaultPackWorker,
      quotaCheck: (totalBytes) => checkQuota(totalBytes),
      onDecision: (decision) => {
        if (attempt !== state.receive.attempt) return;
        if (!decision.ok) {
          const message = quotaFailureMessage(decision);
          setMsg(els.receiveMessage, message, "error");
          setReceiveFallback(
            "This device doesn't have enough free storage for the pack. Free up space, then import the .zip file or try again.",
          );
        }
      },
    });

  const showAddHomeStep = () => {
    if (!els.addHome) return;
    if (els.addHomeSteps) {
      els.addHomeSteps.replaceChildren();
      for (const text of addHomeSteps(window)) {
        const li = document.createElement("li");
        li.textContent = text;
        els.addHomeSteps.appendChild(li);
      }
    }
    els.addHome.hidden = false;
    try {
      els.addHome.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {
      // ignore
    }
  };

  const packDone = (manifestHash) => {
    if (state.receive.packDone) return;
    state.receive.packDone = true;
    clearReceiveTimers();
    showTrack(els.receiveProgress);
    setBar(els.receiveBar, 100);
    setReceiveFallback("");
    setMsg(els.receiveMessage, "");
    setReceiveStatus(
      manifestHash ? "Pack installed on this device." : "Pack installed.",
      "ok",
    );
    try {
      clearSyncStaging(state.staging);
    } catch {
      // ignore
    }
    if (isStandalone(window)) {
      location.assign("/play/");
      return;
    }
    showAddHomeStep();
  };

  const receiveFailed = (err) => {
    const message = err?.message ?? String(err);
    const quota = isQuotaError(err);
    if (quota) {
      setReceiveStatus("Not enough storage space.", "error");
      setMsg(
        els.receiveMessage,
        /quota/i.test(message)
          ? message
          : `${message} — not enough free storage on this device. Free up space and try again.`,
        "error",
      );
    } else {
      setReceiveStatus("Receive failed.", "error");
      setMsg(els.receiveMessage, `Receive failed: ${message}`, "error");
    }
    setReceiveFallback(
      "Direct transfer didn't finish. Both devices must be connected to the same Wi-Fi network — different networks, guest Wi-Fi/client isolation, or VPNs block it. Import the .zip file below or ask the other device for a new code.",
    );
  };

  const startReceive = async (inputCode) => {
    const code = normalizeRoomCode(inputCode);
    if (!isValidRoomCode(code)) {
      setMsg(
        els.manualError,
        "Enter the 6-character code shown on the other device (letters/numbers, no 0, 1, I or O). Both devices must be connected to the same Wi-Fi network.",
        "error",
      );
      return;
    }
    resetSend();
    cancelReceive({ clearStaging: false });
    const attempt = state.receive.attempt;
    state.receive.controller = new AbortController();
    state.receive.packDone = false;
    state.receive.connected = false;
    state.receive.totalBytes = 0;
    setMsg(els.manualError, "");
    setMsg(els.receiveMessage, "");
    setMsg(els.zipStatus, "");
    setReceiveFallback("");
    if (els.addHome) els.addHome.hidden = true;
    if (els.receiveProgress) els.receiveProgress.hidden = true;
    setBar(els.receiveBar, 0);
    if (els.manualCode) els.manualCode.value = code;
    setReceiveStatus(`Joining room ${code}…`, "info");
    armReceiveFallbackTimer(attempt);

    let ws;
    try {
      ws = connectSignaling(signalUrl());
    } catch (err) {
      if (attempt !== state.receive.attempt) return;
      receiveFailed(err);
      return;
    }
    state.receive.ws = ws;
    let root;
    try {
      root = await getOpfsRoot();
    } catch (err) {
      if (attempt !== state.receive.attempt) return;
      try {
        ws.close();
      } catch {
        // ignore
      }
      receiveFailed(err);
      return;
    }
    if (attempt !== state.receive.attempt) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      return;
    }
    try {
      const result = await receiveAssets({
        ws,
        roomId: code,
        root,
        signal: state.receive.controller?.signal,
        staging: state.staging,
        workerFactory: makeQuotaWorkerFactory(attempt),
        onProgress: (event) => handleReceiveProgress(event, attempt),
      });
      if (attempt !== state.receive.attempt) return;
      clearReceiveTimers();
      if (result && result.cancelled) return;
      if (result && result.fallback) {
        setReceiveStatus("Direct transfer timed out.", "warn");
        setReceiveFallback(
          "Direct transfer didn't connect within 8 seconds or the link dropped. Both devices must be connected to the same Wi-Fi network — different networks, guest Wi-Fi/client isolation, or VPNs won't work. Import the .zip file below or ask the other device for a new code.",
        );
        return;
      }
      if (result && result.manifestHash) {
        packDone(result.manifestHash);
      } else {
        receiveFailed(new Error("Transfer ended without a saved pack."));
      }
    } catch (err) {
      if (attempt !== state.receive.attempt) return;
      clearReceiveTimers();
      receiveFailed(err);
    }
  };

  const runManualImport = async (file) => {
    if (!file || state.receive.importing) return;
    resetSend();
    cancelReceive({ clearStaging: true });
    const attempt = state.receive.attempt;
    state.receive.controller = null;
    state.receive.importController = new AbortController();
    state.receive.packDone = false;
    state.receive.importing = true;
    if (els.addHome) els.addHome.hidden = true;
    setMsg(els.receiveMessage, "");
    setMsg(els.manualError, "");
    setMsg(els.zipStatus, "");
    setReceiveFallback("");
    if (els.receiveProgress) els.receiveProgress.hidden = false;
    setBar(els.receiveBar, 0);
    const name = file.name || "pack.zip";
    setReceiveStatus(`Importing ${name}…`, "info");

    try {
      const decision = await checkQuota(file.size);
      if (attempt !== state.receive.attempt) return;
      if (!decision.ok) {
        setReceiveStatus("Not enough storage space.", "error");
        setMsg(els.zipStatus, quotaFailureMessage(decision), "error");
        setReceiveFallback("Free up space on this device, then import the .zip file again.");
        return;
      }
      const result = await importZipFile({
        file,
        createWorker: defaultPackWorker,
        signal: state.receive.importController?.signal,
        onProgress: (event) => {
          if (attempt !== state.receive.attempt) return;
          const total = event.total || 0;
          if (total > 0) {
            setBar(els.receiveBar, progressPercent(event.bytes, total));
            setReceiveStatus(
              formatProgress({ direction: "receive", bytes: event.bytes, total }),
              "info",
            );
          } else {
            setReceiveStatus(`Importing… ${formatMB(event.bytes)}`, "info");
          }
        },
      });
      if (attempt !== state.receive.attempt) return;
      if (result && result.manifestHash) {
        packDone(result.manifestHash);
      } else {
        receiveFailed(new Error("Import ended without a saved pack."));
      }
    } catch (err) {
      if (attempt !== state.receive.attempt) return;
      const message = err?.message ?? String(err);
      if (isQuotaError(err)) {
        setReceiveStatus("Not enough storage space.", "error");
        setMsg(
          els.zipStatus,
          `${message} — the device ran out of space while importing. Free up space and try again.`,
          "error",
        );
      } else {
        setReceiveStatus("Import failed.", "error");
        setMsg(els.zipStatus, `Import failed: ${message}`, "error");
      }
      setReceiveFallback(
        "The .zip file couldn't be imported. Make sure it is the d2s-asset-pack.zip from the other device and try again.",
      );
    } finally {
      if (attempt === state.receive.attempt) {
        state.receive.importing = false;
        state.receive.importController = null;
      }
      if (els.zipInput) els.zipInput.value = "";
    }
  };

  // --- mode/tab wiring -----------------------------------------------------
  const setMode = (mode, { updateUrl = true } = {}) => {
    state.mode = mode === "receive" ? "receive" : "send";
    const isSend = state.mode === "send";
    if (els.tabSend) els.tabSend.setAttribute("aria-selected", String(isSend));
    if (els.tabReceive) els.tabReceive.setAttribute("aria-selected", String(!isSend));
    if (els.panelSend) els.panelSend.hidden = !isSend;
    if (els.panelReceive) els.panelReceive.hidden = isSend;
    if (updateUrl) {
      try {
        const url = new URL(location.href);
        url.searchParams.set("mode", state.mode);
        if (isSend) url.searchParams.delete("sync");
        history.replaceState(null, "", url);
      } catch {
        // ignore
      }
    }
    if (isSend) {
      if (!state.send.started && lanPermissionSupported()) {
        showSendStart();
      } else {
        showSendCard();
        if (state.send.phase === "idle") startSendRoom();
      }
    }
  };

  if (els.tabSend) els.tabSend.addEventListener("click", () => setMode("send"));
  if (els.tabReceive) els.tabReceive.addEventListener("click", () => setMode("receive"));

  if (els.startSend) {
    els.startSend.addEventListener("click", async () => {
      if (state.send.starting) return;
      state.send.starting = true;
      els.startSend.disabled = true;
      if (els.startSendAnyway) els.startSendAnyway.hidden = true;
      setMsg(els.startSendStatus, "Requesting the local Wi-Fi address…");
      const permission = await requestLanAddressPermission();
      state.send.starting = false;
      els.startSend.disabled = false;
      if (permission.granted || !permission.supported) {
        state.send.started = true;
        setMsg(els.startSendStatus, "");
        showSendCard();
        startSendRoom();
        return;
      }
      setMsg(
        els.startSendStatus,
        "Microphone permission wasn't granted. Android phones often can't reach this device without it — allow microphone access for this site and try again, or use the .zip Pack below.",
        "warn",
      );
      if (els.startSendAnyway) els.startSendAnyway.hidden = false;
    });
  }
  if (els.startSendAnyway) {
    els.startSendAnyway.addEventListener("click", () => {
      if (state.send.starting) return;
      state.send.started = true;
      setMsg(els.startSendStatus, "");
      showSendCard();
      startSendRoom();
    });
  }

  if (els.sendNewCode) els.sendNewCode.addEventListener("click", () => startSendRoom());
  if (els.copyLink) {
    els.copyLink.addEventListener("click", async () => {
      if (!state.send.shareUrl) return;
      try {
        await navigator.clipboard.writeText(state.send.shareUrl);
        els.copyLink.textContent = "Copied";
        setTimeout(() => {
          if (els.copyLink) els.copyLink.textContent = "Copy link";
        }, 1600);
      } catch {
        setSendWarning("Couldn't copy the link — select and copy it manually.");
      }
    });
  }
  if (els.downloadZip) els.downloadZip.addEventListener("click", downloadPack);

  if (els.manualCode) {
    els.manualCode.addEventListener("input", () => {
      const cleaned = els.manualCode.value
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, SYNC_CODE_LENGTH);
      if (els.manualCode.value !== cleaned) els.manualCode.value = cleaned;
      setMsg(els.manualError, "");
    });
  }
  if (els.manualForm) {
    els.manualForm.addEventListener("submit", (event) => {
      event.preventDefault();
      startReceive(els.manualCode ? els.manualCode.value : "");
    });
  }
  if (els.zipInput) {
    els.zipInput.addEventListener("change", () => {
      const file = els.zipInput.files && els.zipInput.files[0];
      if (file) runManualImport(file);
    });
  }
  if (els.continueGame) {
    els.continueGame.addEventListener("click", () => {
      location.assign("/play/");
    });
  }

  window.addEventListener("pagehide", () => {
    cancelSend();
    cancelReceive({ clearStaging: true });
    try {
      clearSyncStaging(state.staging);
    } catch {
      // ignore
    }
  });

  // --- boot ----------------------------------------------------------------
  const params = parseSyncParams(location.search);
  if (params.mode === "send") {
    setMode("send", { updateUrl: false });
  } else {
    setMode("receive", { updateUrl: false });
    if (params.room) {
      if (els.manualCode) els.manualCode.value = params.room;
      startReceive(params.room);
    } else if (params.error === "invalid-code") {
      setReceiveStatus("That link's code is missing or invalid.", "warn");
      setMsg(
        els.manualError,
        "Enter the 6-character code from the other device, or import the .zip file below. Both devices must be connected to the same Wi-Fi network.",
        "error",
      );
    } else {
      setReceiveStatus(
        "Enter the pairing code or import a .zip file. Both devices must be connected to the same Wi-Fi network.",
        "info",
      );
    }
  }
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  try {
    startSyncPage();
  } catch (err) {
    const message = err && err.stack ? err.stack : String(err);
    const el = document.getElementById("send-state-text");
    if (el) el.textContent = `Sync page failed to start: ${message}`;
    throw err;
  }
}
