// Replay kit module worker.
//
// Protocol (fixed, see the browser-port plan / spec 7.5):
//   in:  { type: "run", job, publicDir, d2Dir, due, kitId? }
//   out: { type: "progress", done, total }
//        { type: "verdict", verdict }
//        { type: "timeout", message }
//        { type: "error", message }
//
// In the browser this file runs as a module Web Worker. It prefetches the kit
// files served under /kit/, unpacks them into the in-memory VFS, installs the
// fs shim, then loads the kit's own tools/replay/worker.mjs (import-rewritten
// and served from a blob URL) and bridges its parentPort message channel onto
// the protocol above. Importing this file in Node only exposes the pure
// helpers; the worker starts only when globalThis.postMessage exists.

import { createVfs } from "./kit-vfs.js";
import { rewriteNodeImports } from "../lib/import-rewrite.mjs";
import { setVfs } from "./node/fs.js";
import { parentPort } from "./node/worker_threads.js";

export const KIT_WORKER_PATH = "tools/replay/worker.mjs";

// Kit files fetched asynchronously before the kit runs (the public/ tree is
// copied verbatim from the web root). Any other /kit/ or /d2/ path the kit
// asks for falls back to a synchronous fetch through the VFS wrapper below.
export const KIT_FILES = [
  "kit.json",
  "modules.json.gz",
  "pixi.mjs",
  "tools/replay/worker.cjs",
  "tools/replay/sim.json",
  "public/manifest.json",
  "public/changelog.json",
  "public/site.json",
  "public/robots.txt",
  "public/sitemap.xml",
  "public/llms.txt",
];
export const REQUIRED_KIT_FILES = new Set(["kit.json", "modules.json.gz", "pixi.mjs"]);

// --- pure protocol helpers ---

/**
 * Encode a run envelope to its wire form (JSON). The message must already be
 * `{ type: "run", job, publicDir, d2Dir, due }` (optionally `kitId`).
 */
export function encodeRun(message) {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new TypeError("encodeRun: the run message must be an object");
  }
  if (message.type !== "run") throw new TypeError('encodeRun: the message type must be "run"');
  if (message.job === undefined || message.job === null) throw new TypeError("encodeRun: the run message needs a job");
  if (typeof message.publicDir !== "string" || typeof message.d2Dir !== "string") {
    throw new TypeError("encodeRun: the run message needs publicDir and d2Dir strings");
  }
  if (!Number.isFinite(message.due)) throw new TypeError("encodeRun: the run message needs a numeric due");
  const out = {
    type: "run",
    job: message.job,
    publicDir: message.publicDir,
    d2Dir: message.d2Dir,
    due: message.due,
  };
  if (typeof message.kitId === "string" && message.kitId) out.kitId = message.kitId;
  return JSON.stringify(out);
}

/**
 * Decode and validate a protocol message (a JSON string or a structured-clone
 * object, as a Web Worker receives it). Throws on unknown or malformed shapes.
 */
export function decodeMessage(raw) {
  const message = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new TypeError("decodeMessage: the message must be an object");
  }
  switch (message.type) {
    case "run": {
      if (message.job === undefined || message.job === null) throw new TypeError("decodeMessage: run needs a job");
      if (typeof message.publicDir !== "string" || typeof message.d2Dir !== "string") {
        throw new TypeError("decodeMessage: run needs publicDir and d2Dir strings");
      }
      if (!Number.isFinite(message.due)) throw new TypeError("decodeMessage: run needs a numeric due");
      if (message.kitId !== undefined && typeof message.kitId !== "string") {
        throw new TypeError("decodeMessage: run kitId must be a string");
      }
      const out = {
        type: "run",
        job: message.job,
        publicDir: message.publicDir,
        d2Dir: message.d2Dir,
        due: message.due,
      };
      if (typeof message.kitId === "string" && message.kitId) out.kitId = message.kitId;
      return out;
    }
    case "progress":
      return { type: "progress", done: Number(message.done) || 0, total: Number(message.total) || 0 };
    case "verdict":
      if (!("verdict" in message)) throw new TypeError("decodeMessage: verdict message needs a verdict");
      return { type: "verdict", verdict: message.verdict };
    case "timeout":
      return { type: "timeout", message: String(message.message ?? "") };
    case "error":
      return { type: "error", message: String(message.message ?? "") };
    default:
      throw new TypeError(`decodeMessage: unknown message type ${JSON.stringify(message.type)}`);
  }
}

// --- source preparation for the kit module ---

const CREATE_REQUIRE_IMPORT =
  /\bimport\s*\{\s*createRequire\s+as\s+([A-Za-z_$][\w$]*)\s*\}\s*from\s*(["'])node:module\2\s*;?/g;

// node:module is not shimmed (and cannot be meaningfully in a browser); the kit
// bundle only calls __kitRequire(import.meta.url) to bind `require`, which is
// never used on the replay path. Replace it with a lazy stub so the module
// loads and a stray require fails loudly.
function stripNodeModule(source) {
  return source.replace(
    CREATE_REQUIRE_IMPORT,
    (_, name) => `const ${name} = () => (id) => { throw new Error("not available in the browser: require(" + id + ")"); };`
  );
}

function kitRootNorm(kitRoot) {
  const clean = String(kitRoot ?? "/kit").replace(/\/+$/, "");
  return clean === "" ? "" : clean.startsWith("/") ? clean : `/${clean}`;
}

export function normalizeKitId(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Append the `?v=<kitId>` cache-busting query to a /kit/ asset URL. */
export function kitAssetUrl(path, kitId) {
  const url = String(path);
  const id = normalizeKitId(kitId);
  if (!id) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(id)}`;
}

function kitFileUrl(kitRoot, rel) {
  return `file://${kitRootNorm(kitRoot)}/${rel}`;
}

/**
 * Rewrite the kit worker source for a blob URL module in a browser worker.
 * Pure helper: `rewriteNodeImports` handles the node:* specifiers, then:
 *  - node:module's createRequire becomes a lazy throwing stub,
 *  - root-relative /shim/node/* specifiers become absolute URLs (blob: bases
 *    cannot resolve relative references),
 *  - the url shim may be replaced by a blob wrapper (so pathToFileURL maps
 *    the kit's file paths onto blob URLs it can import),
 *  - import.meta.url is pinned to the kit's virtual path so its `root`
 *    computation lands on the VFS kit root.
 */
export function prepareWorkerSource(source, { origin = "", kitRoot = "/kit", urlShim = null } = {}) {
  const root = kitRootNorm(kitRoot);
  const resolveShim = (spec) => {
    if (spec === "/shim/node/url.js" && urlShim) return urlShim;
    return `${origin}${spec}`;
  };
  let out = rewriteNodeImports(source);
  out = stripNodeModule(out);
  out = out.replace(/(\bfrom\s*)(["'])(\/shim\/node\/[^"']+)\2/g, (match, pre, quote, spec) => {
    return `${pre}${quote}${resolveShim(spec)}${quote}`;
  });
  out = out.replace(/(\bimport\s*\(\s*)(["'])(\/shim\/node\/[^"']+)\2/g, (match, pre, quote, spec) => {
    return `${pre}${quote}${resolveShim(spec)}${quote}`;
  });
  out = out.replace(/\bimport\.meta\.url\b/g, JSON.stringify(kitFileUrl(root, KIT_WORKER_PATH)));
  return out;
}

function preparePixiSource(source, kitRoot) {
  let out = stripNodeModule(source);
  out = out.replace(/\bimport\.meta\.url\b/g, JSON.stringify(kitFileUrl(kitRoot, "pixi.mjs")));
  return out;
}

// The kit computes `pathToFileURL(join(root, "pixi.mjs")).href` and dynamically
// imports it; browsers refuse file: imports. Wrap the url shim for the kit so
// paths registered in the blob maps resolve to blob URLs instead.
function urlShimWrapperSource(baseHref) {
  return `
import * as base from ${JSON.stringify(baseHref)};
export const URL = base.URL;
export const URLSearchParams = base.URLSearchParams;
export function fileURLToPath(input) {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : String(input?.href ?? input);
  const mapped = globalThis.__d2KitBlobPaths?.get(href);
  if (mapped) return mapped;
  return base.fileURLToPath(input);
}
export function pathToFileURL(path) {
  const mapped = globalThis.__d2KitFileBlobs?.get(String(path));
  if (mapped) return new URL(mapped);
  return base.pathToFileURL(path);
}
export default { URL, URLSearchParams, fileURLToPath, pathToFileURL };
`;
}

// --- VFS over the fetched kit + lazy sync fetch for /d2 and /kit misses ---

function normalizeVfsPath(path) {
  const parts = [];
  for (const seg of String(path).replace(/\\/g, "/").split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return "/" + parts.join("/");
}

function vfsError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

// Dedicated workers may still perform synchronous XHR; that lets the kit's
// sync reads reach /d2/* files (served by the service worker or dev server)
// without having to guess the whole data manifest up front.
function syncFetchBytes(url) {
  if (typeof XMLHttpRequest !== "function") {
    throw new Error(`the replay worker cannot read ${url}: synchronous fetch is not available`);
  }
  const xhr = new XMLHttpRequest();
  xhr.open("GET", url, false);
  try {
    xhr.overrideMimeType("text/plain; charset=x-user-defined");
  } catch {
    // Not fatal: some engines ignore overrideMimeType on sync requests.
  }
  xhr.send(null);
  if (xhr.status < 200 || xhr.status >= 300) return null;
  const text = xhr.responseText;
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

function createReplayVfs(files, { kitRoot, d2Dir, kitId = null }) {
  const base = createVfs(files);
  const fetched = new Map();
  const root = kitRootNorm(kitRoot) || "/";
  const d2 = normalizeVfsPath(d2Dir || "/d2");
  const version = normalizeKitId(kitId);

  const remoteUrlFor = (path) => {
    if (root !== "/" && (path === root || path.startsWith(`${root}/`))) {
      return kitAssetUrl(`/kit/${path.slice(root.length + 1)}`, version);
    }
    if (path === d2 || path.startsWith(`${d2}/`)) {
      return `/d2/${path.slice(d2.length + 1)}`;
    }
    return null;
  };

  const have = (path) => {
    if (fetched.has(path)) return true;
    if (base.existsSync(path)) return true;
    const url = remoteUrlFor(path);
    if (!url) return false;
    try {
      const bytes = syncFetchBytes(url);
      if (!bytes) return false;
      fetched.set(path, bytes);
      return true;
    } catch {
      return false;
    }
  };

  return {
    readFileSync(path) {
      const p = normalizeVfsPath(path);
      if (fetched.has(p)) return fetched.get(p).slice();
      if (base.existsSync(p)) return base.readFileSync(p);
      if (have(p)) return fetched.get(p).slice();
      throw vfsError(`ENOENT: no such file or directory, open '${p}'`, "ENOENT");
    },
    existsSync(path) {
      const p = normalizeVfsPath(path);
      return have(p);
    },
    readdirSync(path) {
      return base.readdirSync(normalizeVfsPath(path));
    },
    statSync(path) {
      const p = normalizeVfsPath(path);
      if (fetched.has(p)) {
        const size = fetched.get(p).length;
        return { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false, size };
      }
      if (base.existsSync(p)) return base.statSync(p);
      if (have(p)) {
        const size = fetched.get(p).length;
        return { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false, size };
      }
      throw vfsError(`ENOENT: no such file or directory, stat '${p}'`, "ENOENT");
    },
  };
}

// --- kit fetching ---

function kitRootFor(publicDir) {
  const clean = normalizeVfsPath(publicDir || "/kit/public");
  if (clean === "/kit/public") return "/kit";
  if (clean.endsWith("/public")) return clean.slice(0, -"/public".length) || "/";
  return "/kit";
}

function mapKey(kitRoot, rel) {
  const root = kitRootNorm(kitRoot);
  return `${root === "" ? "" : root.slice(1)}/${rel}`;
}

export async function fetchKitSource(kitRoot, kitId = null) {
  const files = new Map();
  const version = normalizeKitId(kitId);

  const prefetched = await Promise.all(
    KIT_FILES.map(async (rel) => {
      try {
        const res = await fetch(kitAssetUrl(`/kit/${rel}`, version));
        if (!res.ok) return { rel, bytes: null, status: res.status };
        return { rel, bytes: new Uint8Array(await res.arrayBuffer()), status: res.status };
      } catch (error) {
        return { rel, bytes: null, status: 0, error };
      }
    })
  );
  for (const { rel, bytes, status, error } of prefetched) {
    if (bytes) {
      files.set(mapKey(kitRoot, rel), bytes);
    } else if (REQUIRED_KIT_FILES.has(rel)) {
      throw new Error(`couldn't fetch the replay kit's ${rel} (${error ? error.message ?? error : `HTTP ${status}`})`);
    }
  }

  const sourceRes = await fetch(kitAssetUrl(`/kit/${KIT_WORKER_PATH}`, version));
  if (!sourceRes.ok) throw new Error(`couldn't fetch the replay kit's ${KIT_WORKER_PATH} (HTTP ${sourceRes.status})`);
  const source = await sourceRes.text();
  files.set(mapKey(kitRoot, KIT_WORKER_PATH), new TextEncoder().encode(source));
  return { files, source };
}

// --- kit message translation ---

function translateKitMessage(message) {
  if (!message || typeof message !== "object") return null;
  if ("verdict" in message) return { type: "verdict", verdict: message.verdict };
  if (message.type === "verdict") return { type: "verdict", verdict: message.verdict };
  if (message.progress && typeof message.progress === "object") {
    return { type: "progress", done: Number(message.progress.done) || 0, total: Number(message.progress.total) || 0 };
  }
  if (message.type === "progress") {
    return { type: "progress", done: Number(message.done) || 0, total: Number(message.total) || 0 };
  }
  if (message.type === "error") return { type: "error", message: String(message.message ?? "") };
  return null;
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

// Minimal Node `process` for the kit bundle, which reads the global rather
// than importing a shim. Mirrors shim/node/process.js (whose module fails to
// parse on duplicate named exports) plus the few members the kit touches.
function createProcessBridge(port) {
  const env = {};
  const listeners = new Map();
  const on = (event, fn) => {
    const list = listeners.get(event) ?? [];
    list.push(fn);
    listeners.set(event, list);
  };
  const emit = (event, ...args) => {
    for (const fn of listeners.get(event) ?? []) fn(...args);
  };
  return {
    env,
    argv: [],
    platform: "browser",
    version: "v0.0.0-browser",
    versions: {},
    browser: true,
    pid: 0,
    cwd: () => "/",
    chdir() {},
    exit(code = 0) {
      emit("exit", code);
      if (typeof globalThis.close === "function") globalThis.close();
    },
    nextTick(fn, ...args) {
      queueMicrotask(() => fn(...args));
    },
    on,
    once(event, fn) {
      const wrap = (...args) => {
        listeners.set(event, (listeners.get(event) ?? []).filter((f) => f !== wrap));
        fn(...args);
      };
      on(event, wrap);
    },
    off(event, fn) {
      listeners.set(event, (listeners.get(event) ?? []).filter((f) => f !== fn));
    },
    emit,
    stdout: { write() {} },
    stderr: { write() {} },
    memoryUsage: () => ({ heapUsed: 0, rss: 0 }),
    cpuUsage: () => ({ user: 0, system: 0 }),
    hrtime: Object.assign(() => [0, 0], {
      bigint: () => BigInt(Math.round((globalThis.performance?.now?.() ?? 0) * 1e6)),
    }),
    resourceUsage: () => ({ maxRSS: 0 }),
    getBuiltinModule() {
      throw new Error("not available in the browser");
    },
    parentPort: port,
  };
}

// --- browser worker entry ---

function startWorker() {
  const realAddEventListener = globalThis.addEventListener.bind(globalThis);
  const realPostMessage = globalThis.postMessage.bind(globalThis);
  const realSetTimeout = globalThis.setTimeout.bind(globalThis);
  const realClearTimeout = globalThis.clearTimeout.bind(globalThis);
  const realDispatchEvent = typeof globalThis.dispatchEvent === "function"
    ? globalThis.dispatchEvent.bind(globalThis)
    : null;
  const closeSelf = typeof globalThis.close === "function" ? globalThis.close.bind(globalThis) : () => {};

  let runStarted = false;
  let finished = false;
  let deadlineTimer = null;
  let blobUrls = [];

  const revokeBlobs = () => {
    const urls = blobUrls;
    blobUrls = [];
    for (const url of urls) {
      try {
        globalThis.URL.revokeObjectURL(url);
      } catch {
        // Worker may already be closing.
      }
    }
  };

  const post = (message) => {
    try {
      realPostMessage(message);
    } catch {
      // Channel closed by the manager.
    }
  };

  const finishWith = (message) => {
    if (finished) return;
    finished = true;
    if (deadlineTimer !== null) {
      realClearTimeout(deadlineTimer);
      deadlineTimer = null;
    }
    post(message);
    revokeBlobs();
    // Let the posted message flush before tearing the worker down.
    realSetTimeout(() => closeSelf(), 20);
  };

  const succeed = (verdict) => finishWith({ type: "verdict", verdict });
  const fail = (message) => finishWith({ type: "error", message: String(message ?? "the replay failed") });
  const timeout = (message) =>
    finishWith({ type: "timeout", message: String(message ?? "the replay ran past its due time") });

  // worker_threads.parentPort.postMessage calls globalThis.postMessage; map the
  // kit's messages onto the protocol envelopes instead of leaking them raw.
  globalThis.postMessage = (message) => {
    const mapped = translateKitMessage(message);
    if (!mapped) return;
    if (mapped.type === "verdict") succeed(mapped.verdict);
    else if (mapped.type === "error") fail(mapped.message);
    else if (mapped.type === "progress" && !finished) post(mapped);
  };

  const runKit = async (run) => {
    const { job, publicDir, d2Dir, due } = run;
    const kitId = normalizeKitId(run.kitId) ?? normalizeKitId(globalThis.__d2KitId);
    const kitRoot = kitRootFor(publicDir);
    const { files, source } = await fetchKitSource(kitRoot, kitId);
    const vfs = createReplayVfs(files, { kitRoot, d2Dir, kitId });
    setVfs(vfs);

    // Globals the kit bundle expects from Node (it uses `process` directly and
    // its headless clock uses setImmediate when present).
    globalThis.process = createProcessBridge(parentPort);
    if (typeof globalThis.setImmediate !== "function") {
      globalThis.setImmediate = (fn, ...args) => realSetTimeout(fn, 0, ...args);
    }

    const origin = globalThis.location?.origin ?? "";
    const pixiRel = "pixi.mjs";
    const pixiBytes = files.get(mapKey(kitRoot, pixiRel));
    if (!pixiBytes) throw new Error("the replay kit has no pixi.mjs");
    const pixiSource = preparePixiSource(new TextDecoder().decode(pixiBytes), kitRoot);
    const pixiBlob = globalThis.URL.createObjectURL(new Blob([pixiSource], { type: "text/javascript" }));
    // The kit computes join(root, "pixi.mjs") -> "/kit/pixi.mjs" in the VFS.
    globalThis.__d2KitFileBlobs = new Map([[`${kitRootNorm(kitRoot)}/${pixiRel}`, pixiBlob]]);
    globalThis.__d2KitBlobPaths = new Map([[pixiBlob, `${kitRootNorm(kitRoot)}/${pixiRel}`]]);

    const urlShimBlob = globalThis.URL.createObjectURL(
      new Blob([urlShimWrapperSource(`${origin}/shim/node/url.js`)], { type: "text/javascript" })
    );
    const prepared = prepareWorkerSource(source, { origin, kitRoot, urlShim: urlShimBlob });
    const kitBlob = globalThis.URL.createObjectURL(new Blob([prepared], { type: "text/javascript" }));
    blobUrls = [pixiBlob, urlShimBlob, kitBlob];

    // The kit's worker_threads shim attaches its `message` listener to
    // globalThis when it registers parentPort.on("message", ...). Wait for that
    // registration (the kit awaits its first message at top level, so it must
    // be delivered before awaiting the module import).
    let resolveReady;
    const ready = new Promise((resolve) => (resolveReady = resolve));
    const originalAdd = globalThis.addEventListener;
    const waitingAdd = function (type, listener, options) {
      const result = originalAdd.call(this, type, listener, options);
      if (type === "message") queueMicrotask(() => resolveReady());
      return result;
    };
    globalThis.addEventListener = waitingAdd;
    const restoreAdd = () => {
      if (globalThis.addEventListener === waitingAdd) globalThis.addEventListener = originalAdd;
    };

    const loadPromise = import(kitBlob);
    loadPromise.catch((error) => fail(`the replay kit failed to load: ${errorMessage(error)}`));
    loadPromise.then(() => {}, () => {}).finally(revokeBlobs);
    const registered = await Promise.race([
      ready.then(() => true),
      loadPromise.then(() => false, () => false),
    ]);
    restoreAdd();
    if (!registered) {
      if (!finished) fail("the replay kit ended before it asked for its job");
      return;
    }

    const deliver = () => {
      if (realDispatchEvent) {
        realDispatchEvent(new MessageEvent("message", { data: { job, publicDir, d2Dir, due } }));
      } else {
        globalThis.dispatchEvent(new MessageEvent("message", { data: { job, publicDir, d2Dir, due } }));
      }
    };
    deliver();
  };

  realAddEventListener("message", (event) => {
    if (runStarted) return;
    let message;
    try {
      message = decodeMessage(event.data);
    } catch {
      return; // Not a protocol message (e.g. the synthetic kit delivery).
    }
    if (message.type !== "run") return;
    runStarted = true;
    const remaining = message.due - Date.now();
    deadlineTimer = realSetTimeout(
      () => timeout("the replay ran past its due time"),
      Number.isFinite(remaining) ? Math.max(0, remaining) : 0
    );
    runKit(message).catch((error) => fail(errorMessage(error)));
  });
}

if (typeof globalThis.postMessage === "function" && typeof globalThis.addEventListener === "function") {
  startWorker();
}
