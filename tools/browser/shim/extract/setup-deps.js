// Browser setup-page deps for installDesktopBridge (window.d2desktop).
//
// createSetupDeps(deps) returns the DesktopDeps shape consumed by Task 7's
// bridge: { state, pickFolder, prepare, extract, cancel, play, report,
// navigate }. extract() spawns /shim/extract/extractor.worker.js (module
// worker), feeds its synchronous-FS broker from the async input source on the
// setup page (SharedArrayBuffer protocol in ./protocol.js), and on the worker's
// `done` message computes the generation manifestHash and calls activate()
// LAST (failed extraction never activates). Importable in Node: no browser
// globals are touched at import time and all browser seams are injectable.
import {
  createView,
  decodeRequest,
  encodeResponse,
  HEADER_BYTES,
  READ,
  STAT,
  READDIR,
  STATE_IDLE,
  STATE_REQUEST,
} from "./protocol.js?v=3";
import { createDirectorySource, openFromInput } from "./dir-source.js";
import { activate, genPath, newGeneration, readActive } from "../opfs.js";
import { manifestHash } from "../asset-pack.mjs";
import { postAttest } from "../attest.js";

// `?v=3` cache-busts the extraction-lanes + event-driven broker deploy. The
// custom domain caches /shim/* for 4 hours, so bump this (and the matching
// bootstrap/import queries in index.js, setup-deps.js and extractor.worker.js)
// whenever shipping browser-side setup changes.
export const DEFAULT_WORKER_URL = "/shim/extract/extractor.worker.js?v=3";
export const DEFAULT_SAB_SIZE = 1024 * 1024 + HEADER_BYTES;

const BROKER_STATUS_OK = 0;
const BROKER_STATUS_ENOENT = 1;
const BROKER_STATUS_EISDIR = 2;
const BROKER_STATUS_ERROR = 3;

const encoder = new TextEncoder();

// Classic Diablo II archives (mirrors extracted/desktop/dist/main.cjs).
export const BASE_MPQS = Object.freeze(["d2data.mpq", "d2char.mpq", "d2sfx.mpq"]);
export const LOD_MPQS = Object.freeze(["d2exp.mpq"]);
export const PATCH_MPQS = Object.freeze(["patch_d2.mpq"]);
export const OPTIONAL_MPQS = Object.freeze(["d2music.mpq", "d2xmusic.mpq", "d2speech.mpq", "d2xtalk.mpq"]);

const FAILED_READ_MESSAGE = "That folder can\u2019t be read.";
const NOT_INSTALL_MESSAGE =
  "That folder isn\u2019t a Diablo II install, and none was found inside it: no d2data.mpq, nor Diablo II: Resurrected\u2019s Data folder. Pick the folder that holds Diablo II\u2019s .mpq files, or Diablo II: Resurrected\u2019s (from Steam, in steamapps/common).";

function failedCheck(dir, message) {
  return { dir: dir ?? "", ok: false, message, warning: null };
}

/**
 * Pure checkInstall-shaped verdict for a folder's top-level entry names.
 * @param {string} dir display/install path label
 * @param {Iterable<string>} names top-level entry names
 * @returns {{dir:string, ok:boolean, kind?:string, message:string|null, warning:string|null}}
 */
export function inspectInstallNames(dir, names) {
  const lower = new Set(Array.from(names ?? [], (name) => String(name).toLowerCase()));
  const fail = (message) => failedCheck(dir, message);

  if (!lower.has("d2data.mpq")) {
    if (!lower.has("d2r.exe")) {
      if ([...lower].some((name) => /^diablo iii(64)?( launcher)?\.exe$/.test(name))) {
        return fail("This is Diablo III\u2019s folder. Choose Diablo II: Resurrected\u2019s or Diablo II\u2019s (1.14).");
      }
      if ([...lower].some((name) => /^diablo iv( launcher)?\.exe$/.test(name))) {
        return fail("This is Diablo IV\u2019s folder. Choose Diablo II: Resurrected\u2019s or Diablo II\u2019s (1.14).");
      }
    }
    if (lower.has("data")) {
      return { dir, ok: true, kind: "d2r", message: null, warning: null };
    }
    return fail(NOT_INSTALL_MESSAGE);
  }

  const missing = (wanted) => wanted.filter((name) => !lower.has(name));
  const base = missing(BASE_MPQS);
  if (base.length) {
    return fail(`Diablo II\u2019s ${base.join(", ")} ${base.length > 1 ? "are" : "is"} missing from that folder.`);
  }
  if (missing(LOD_MPQS).length) {
    return fail(
      "Lord of Destruction isn\u2019t installed there (d2exp.mpq is missing). D2 Survivors needs Diablo II and its expansion.",
    );
  }
  if (missing(PATCH_MPQS).length) {
    return fail("patch_d2.mpq is missing: update Diablo II to patch 1.14 first.");
  }
  const optional = missing(OPTIONAL_MPQS);
  const warning = optional.length
    ? `${optional.join(", ")} ${optional.length > 1 ? "are" : "is"} missing: the game plays without that music or speech.`
    : null;
  return { dir, ok: true, kind: "classic", message: null, warning };
}

function summarizeNames(names) {
  return Array.from(names ?? [], (name) => String(name))
    .sort()
    .slice(0, 60);
}

function isNotFound(err) {
  return Boolean(err) && (err.name === "NotFoundError" || err.code === "ENOENT");
}

async function listHandleNames(dir) {
  const names = [];
  if (typeof dir.keys === "function") {
    for await (const name of dir.keys()) names.push(String(name));
  } else if (typeof dir.entries === "function") {
    for await (const [name] of dir.entries()) names.push(String(name));
  } else if (typeof dir[Symbol.asyncIterator] === "function") {
    for await (const [name] of dir) names.push(String(name));
  } else if (typeof dir.values === "function") {
    for await (const child of dir.values()) {
      if (child?.name) names.push(String(child.name));
    }
  }
  return names.sort();
}

async function sourceFromHandle(handle, { tolerateListError = false } = {}) {
  const dir = (handle && typeof handle.name === "string" && handle.name) || "install";
  let names = [];
  try {
    names = await listHandleNames(handle);
  } catch (err) {
    if (!tolerateListError) throw err;
  }
  return { kind: "dir", dir, names, handle, dirSource: createDirectorySource(handle) };
}

function inputRootInfo(files) {
  const entries = [];
  for (const file of Array.from(files ?? [])) {
    if (!file) continue;
    const raw = file.webkitRelativePath || file.name || "";
    const parts = String(raw)
      .replace(/\\/g, "/")
      .split("/")
      .filter((part) => part !== "" && part !== ".");
    if (!parts.length) continue;
    entries.push({ file, parts });
  }
  if (!entries.length) return { dir: "", names: [] };
  const top = entries[0].parts[0];
  const strip = entries.every((entry) => entry.parts.length > 1 && entry.parts[0] === top) ? 1 : 0;
  const names = new Set();
  for (const entry of entries) {
    const name = entry.parts[strip];
    if (name) names.add(name);
  }
  return { dir: strip ? top : ".", names: [...names].sort() };
}

function sourceFromInput(files) {
  const list = Array.from(files ?? []);
  const info = inputRootInfo(list);
  if (!info.names.length) return null;
  return {
    kind: "input",
    dir: info.dir || ".",
    names: info.names,
    files: list,
    dirSource: openFromInput(list),
  };
}

/** Input files as [path under the picked root, File], matching openFromInput's stripped top folder. */
function directInputEntries(files) {
  const parsed = [];
  for (const file of Array.from(files ?? [])) {
    if (!file) continue;
    const raw = String(file.webkitRelativePath || file.name || "");
    const parts = raw
      .replace(/\\/g, "/")
      .split("/")
      .filter((part) => part !== "" && part !== ".");
    if (parts.length) parsed.push({ file, parts });
  }
  if (!parsed.length) return [];
  const top = parsed[0].parts[0];
  const strip = parsed.every((entry) => entry.parts.length > 1 && entry.parts[0] === top) ? 1 : 0;
  return parsed
    .map((entry) => [entry.parts.slice(strip).join("/"), entry.file])
    .filter(([path]) => path.length > 0);
}

/** Walks a picked directory handle and collects every file; used when SharedArrayBuffer is unavailable. */
async function directHandleEntries(handle) {
  const out = [];
  async function children(dir) {
    const list = [];
    if (typeof dir.entries === "function") {
      for await (const [name, child] of dir.entries()) list.push([String(name), child]);
    } else if (typeof dir.values === "function") {
      for await (const child of dir.values()) list.push([String(child?.name ?? ""), child]);
    } else if (typeof dir[Symbol.asyncIterator] === "function") {
      for await (const [name, child] of dir) list.push([String(name), child]);
    }
    return list;
  }
  async function walk(dir, prefix) {
    for (const [name, child] of await children(dir)) {
      if (!name) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      const isDir = child?.kind === "directory" || typeof child?.getDirectoryHandle === "function";
      if (isDir) await walk(child, rel);
      else if (typeof child?.getFile === "function") out.push([rel, await child.getFile()]);
    }
  }
  await walk(handle, "");
  return out;
}

async function collectDirectEntries(source) {
  if (source.kind === "input") return directInputEntries(source.files);
  if (source.handle && typeof source.handle.getDirectoryHandle === "function") {
    return await directHandleEntries(source.handle);
  }
  if (Array.isArray(source.files)) return directInputEntries(source.files);
  return null;
}

async function normalizeSource(src) {
  if (!src || typeof src !== "object") return null;
  if (typeof src.getDirectoryHandle === "function") {
    return await sourceFromHandle(src, { tolerateListError: true });
  }
  if (
    typeof src.read === "function" &&
    typeof src.stat === "function" &&
    typeof src.readdir === "function"
  ) {
    return {
      kind: src.kind === "input" ? "input" : "dir",
      dir: typeof src.dir === "string" && src.dir ? src.dir : "install",
      names: Array.isArray(src.names) ? src.names.map(String) : [],
      dirSource: src,
    };
  }
  if (src.dirSource) {
    return {
      kind: src.kind === "input" ? "input" : "dir",
      dir: typeof src.dir === "string" && src.dir ? src.dir : "install",
      names: Array.isArray(src.names) ? src.names.map(String) : [],
      dirSource: src.dirSource,
    };
  }
  if (src.handle && typeof src.handle.getDirectoryHandle === "function") {
    const source = await sourceFromHandle(src.handle, { tolerateListError: true });
    if (typeof src.dir === "string" && src.dir) source.dir = src.dir;
    if (Array.isArray(src.names)) source.names = src.names.map(String);
    return source;
  }
  if (src.files || (typeof src.length === "number" && typeof src.getDirectoryHandle !== "function")) {
    const files = src.files ?? src;
    const source = sourceFromInput(files);
    if (source) {
      if (typeof src.dir === "string" && src.dir) source.dir = src.dir;
      if (Array.isArray(src.names)) source.names = src.names.map(String);
    }
    return source;
  }
  return null;
}

// --- broker request handling (setup page side) -----------------------------

function errorBytes(message, maxPayload) {
  let bytes = encoder.encode(String(message ?? "error"));
  if (bytes.length > maxPayload) bytes = bytes.subarray(0, maxPayload);
  return bytes;
}

function brokerStatusFor(err) {
  if (!err) return BROKER_STATUS_ERROR;
  if (isNotFound(err)) return BROKER_STATUS_ENOENT;
  if (err.code === "EISDIR" || err.name === "TypeMismatchError") return BROKER_STATUS_EISDIR;
  return BROKER_STATUS_ERROR;
}

/**
 * Answer one pending sync-FS broker request in the shared buffer, if any.
 * Reads/stat/readdir go through the async directory source and the response is
 * written with encodeResponse() (STATE_RESPONSE) followed by Atomics.notify so
 * the blocked extractor worker wakes. The worker itself resets the state to
 * STATE_IDLE after decoding the response (extractor.worker.js broker loop), so
 * the page must NOT store STATE_IDLE here: doing so before the worker reads
 * would race away STATE_RESPONSE and deadlock the worker's Atomics.wait.
 * @returns {Promise<boolean>} true when a request was handled
 */
export async function handleBrokerRequest(view, source) {
  if (Atomics.load(view.i32, 0) !== STATE_REQUEST) return false;
  const maxPayload = Math.max(0, view.u8.length - HEADER_BYTES);

  let request;
  try {
    request = decodeRequest(view);
  } catch (err) {
    try {
      encodeResponse(view, { status: BROKER_STATUS_ERROR, data: errorBytes(err?.message ?? err, maxPayload) });
      Atomics.notify(view.i32, 0, 1);
    } catch {
      // Buffer too small to answer; the worker will time out.
    }
    return true;
  }

  let status = BROKER_STATUS_OK;
  let data = new Uint8Array(0);
  try {
    if (request.op === READ) {
      const bytes = await source.read(request.path, request.offset, request.length);
      data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (data.length > maxPayload) data = data.subarray(0, maxPayload);
    } else if (request.op === STAT) {
      const stat = await source.stat(request.path);
      const size = Number(stat?.size);
      if (!Number.isFinite(size) || size < 0) throw new Error(`invalid stat size for ${request.path}`);
      data = encoder.encode(JSON.stringify({ size }));
    } else if (request.op === READDIR) {
      const names = await source.readdir(request.path);
      data = encoder.encode(JSON.stringify(Array.from(names ?? [], (name) => String(name))));
    } else {
      throw new Error(`unsupported broker op ${request.op}`);
    }
  } catch (err) {
    status = brokerStatusFor(err);
    data = errorBytes(err?.message ?? err, maxPayload);
  }

  try {
    encodeResponse(view, { status, data });
  } catch (err) {
    encodeResponse(view, { status: BROKER_STATUS_ERROR, data: errorBytes(err?.message ?? err, maxPayload) });
  }
  Atomics.notify(view.i32, 0, 1);
  return true;
}

function isCoarsePointer() {
  try {
    const matchMediaFn = globalThis.matchMedia;
    if (typeof matchMediaFn !== "function") return false;
    return Boolean(matchMediaFn.call(globalThis, "(pointer: coarse)")?.matches);
  } catch {
    return false;
  }
}

/**
 * Resolve browser extraction parallelism from deps and device hints:
 * workers default true; lanes default 4 on desktop, capped at 2 on coarse /
 * mobile pointers or navigator.deviceMemory <= 4, clamped to 1..4.
 * @param {Record<string, any>} [deps]
 * @returns {{ workers: boolean, lanes: number }}
 */
export function resolveExtractionParallelism(deps = {}) {
  const workers = deps.workers === undefined ? true : Boolean(deps.workers);
  const nav = globalThis.navigator;
  const mobile =
    Boolean(deps.isMobile) || Boolean(nav?.userAgentData?.mobile) || isCoarsePointer();
  const deviceMemory = Number(nav?.deviceMemory);
  const lowMemory = Number.isFinite(deviceMemory) && deviceMemory <= 4;
  const cap = mobile || lowMemory ? 2 : 4;
  let requested = cap;
  if (deps.lanes !== undefined && deps.lanes !== null) {
    const parsed = Math.round(Number(deps.lanes));
    if (Number.isFinite(parsed)) requested = parsed;
  }
  const lanes = Math.min(cap, Math.max(1, requested));
  return { workers, lanes };
}

// --- generation hashing / activation ---------------------------------------

function toHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

async function digestHex(bytes, sha256) {
  if (typeof sha256 === "function") {
    const out = await sha256(bytes);
    if (typeof out !== "string") throw new TypeError("setup-deps: sha256 must return a hex string");
    return out;
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== "function") {
    throw new Error("setup-deps: crypto.subtle.digest is not available");
  }
  const digest = await subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

/**
 * Walk d2/<gen>/* recursively and return sorted manifest entries
 * `{path, size, sha256}` (paths relative to the generation directory) plus the
 * manifestHash over them (R3 manifestHash: sorted `path\0size\0sha256\n`).
 * @param {FileSystemDirectoryHandle} root
 * @param {string} gen
 * @param {{ sha256?: (bytes: Uint8Array) => Promise<string>|string }} [options]
 */
export async function hashGeneration(root, gen, options = {}) {
  if (!root) throw new TypeError("hashGeneration: root directory handle is required");
  const [d2Name, genName] = genPath(gen).split("/");
  const d2 = await root.getDirectoryHandle(d2Name, { create: false });
  const genDir = await d2.getDirectoryHandle(genName, { create: false });

  const files = [];
  async function walk(dir, prefix) {
    for await (const [name, child] of dir.entries()) {
      const relPath = prefix ? `${prefix}/${name}` : String(name);
      const isDir =
        child?.kind === "directory" || (child && typeof child.getDirectoryHandle === "function");
      if (isDir) {
        await walk(child, relPath);
        continue;
      }
      const file = await child.getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sha256 = await digestHex(bytes, options.sha256);
      files.push({ path: relPath, size: bytes.byteLength, sha256 });
    }
  }
  await walk(genDir, "");
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const hash = await manifestHash({ files });
  return { files, manifestHash: hash };
}

/**
 * Compute the generation manifestHash over the written files, then call
 * activate(root, { gen, build, manifestHash }) LAST. Any failure while hashing
 * rejects before activation, leaving the previous pointer untouched.
 */
export async function finalizeGeneration(root, { gen, build, sha256, extractor, parts } = {}) {
  const { files, manifestHash: hash } = await hashGeneration(root, gen, { sha256 });
  const active = await activate(root, {
    gen,
    build,
    manifestHash: hash,
    ...(extractor ? { extractor } : {}),
    ...(parts ? { parts } : {}),
  });
  return { files, manifestHash: hash, active };
}

// --- worker event helpers ---------------------------------------------------

function unwrapWorkerMessage(event) {
  if (!event || typeof event !== "object") return event;
  if (event.type === "message" && "data" in event) return event.data;
  if (
    !("type" in event) &&
    "data" in event &&
    event.data &&
    typeof event.data === "object" &&
    "type" in event.data
  ) {
    return event.data;
  }
  return event;
}

// --- setup deps -------------------------------------------------------------

/**
 * Build the DesktopDeps object for installDesktopBridge.
 *
 * Injectable seams (all optional): build, root, gen, includeMusic,
 * compression, names, sab, createSab, sabSize, createWorker, Worker,
 * workerUrl, source, pickFolder, showDirectoryPicker, pickInputFiles,
 * document, prepare, report, navigate, onProgress, sha256, now,
 * brokerIntervalMs, setInterval, clearInterval, apiBase, online, fetch,
 * getToken, token, installKind, workers, lanes, isMobile, isWindows, navigator. On a successful
 * local extraction done, the
 * generation is attested via postAttest() using deps.fetch, deps.apiBase
 * (falling back to globalThis.__d2ApiBase), the build from resolveBuild(),
 * the token from deps.online.token() / deps.getToken() / deps.token, the done
 * manifestHash and deps.installKind ?? "browser"; attestation is best-effort
 * and never fails extraction.
 *
 * @param {Record<string, any>} [deps]
 */
export function createSetupDeps(deps = {}) {
  if (!deps || typeof deps !== "object") throw new TypeError("createSetupDeps: deps must be an object");

  let lastSource = null;
  let lastCheck = null;
  let activeRun = null;
  const now = typeof deps.now === "function" ? deps.now : () => Date.now();

  function resolveBuild() {
    const value = deps.build ?? globalThis.__d2Build ?? "dev";
    return typeof value === "string" && value.length > 0 ? value : String(value);
  }

  function resolveExtractor() {
    const value = deps.extractor ?? globalThis.__d2Extractor ?? null;
    return typeof value === "string" && value.length > 0 ? value : null;
  }

  function resolveNavigator() {
    return deps.navigator ?? globalThis.navigator;
  }

  async function requestPersistentStorage() {
    try {
      const nav = resolveNavigator();
      const persist = nav?.storage?.persist;
      if (typeof persist === "function") await persist.call(nav.storage);
    } catch {
      // Persistent storage is best-effort; extraction works without it.
    }
  }

  const OPFS_CHANGED_MESSAGE = "d2s-opfs-changed";
  const SERVICE_WORKER_READY_TIMEOUT_MS = 500;

  function postToWorkerTarget(target) {
    if (!target || typeof target.postMessage !== "function") return;
    try {
      target.postMessage(OPFS_CHANGED_MESSAGE);
    } catch {
      // A closed or broken Service Worker target is ignored.
    }
  }

  async function notifyOpfsChanged() {
    try {
      const sw = resolveNavigator()?.serviceWorker;
      if (!sw) return;
      const controller = sw.controller ?? null;
      if (controller) postToWorkerTarget(controller);
      if (!sw.ready || typeof sw.ready.then !== "function") return;
      const registration = await new Promise((resolve) => {
        let settled = false;
        let timer = null;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          if (timer !== null) {
            try {
              clearTimeout(timer);
            } catch {
              // Ignore timer cleanup failures.
            }
          }
          resolve(value ?? null);
        };
        timer = setTimeout(() => finish(null), SERVICE_WORKER_READY_TIMEOUT_MS);
        if (timer && typeof timer.unref === "function") timer.unref();
        Promise.resolve(sw.ready).then(
          (value) => finish(value),
          () => finish(null),
        );
      });
      const active = registration?.active ?? null;
      if (active && active !== controller) postToWorkerTarget(active);
    } catch {
      // Service Worker cache invalidation is best-effort.
    }
  }

  function resolveExtractParts() {
    let value = deps.extractParts ?? globalThis.__d2ExtractParts ?? null;
    if (typeof value === "string" && value.length > 0) {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    }
    if (!value || typeof value !== "object" || !value.parts || typeof value.parts !== "object") {
      return null;
    }
    return value;
  }

  function resolveReason() {
    if (typeof deps.reason === "string" && deps.reason.length > 0) return deps.reason;
    let search = "";
    try {
      search = String(globalThis.location?.search ?? "");
    } catch {
      search = "";
    }
    if (!search) return null;
    const reason = new URLSearchParams(search).get("reason");
    return ["first", "missing", "outdated", "reextract", "update"].includes(reason ?? "")
      ? reason
      : null;
  }

  function resolveApiBase() {
    const value = deps.apiBase ?? globalThis.__d2ApiBase ?? "";
    return typeof value === "string" ? value : String(value ?? "");
  }

  function resolveAttestToken() {
    const readers = [
      deps.online && typeof deps.online.token === "function"
        ? () => deps.online.token()
        : null,
      typeof deps.getToken === "function" ? () => deps.getToken() : null,
      deps.token !== undefined
        ? () => (typeof deps.token === "function" ? deps.token() : deps.token)
        : null,
    ];
    for (const read of readers) {
      if (!read) continue;
      try {
        const value = read();
        if (typeof value === "string" && value.trim() !== "") return value.trim();
      } catch {
        // A failing token seam means signed out; try the next source.
      }
    }
    return null;
  }

  async function state() {
    let active = null;
    try {
      const nativeAssets = globalThis.__d2sAndroidAssets;
      if (nativeAssets && typeof nativeAssets.readActive === "function") {
        active = await nativeAssets.readActive();
      }
    } catch {
      active = null;
    }
    if (!active?.manifestHash) {
      try {
        active = await readActive(await resolveRoot());
      } catch {
        active = null;
      }
    }
    return {
      reason: resolveReason(),
      install: null,
      art: false,
      canReturn: Boolean(active?.manifestHash),
      platform: "web",
      version: resolveBuild(),
      home: "/",
    };
  }

  async function pickInputFiles() {
    if (typeof deps.pickInputFiles === "function") return await deps.pickInputFiles();
    if (typeof deps.pickFiles === "function") return await deps.pickFiles();
    const doc = deps.document ?? globalThis.document;
    if (!doc || typeof doc.createElement !== "function") return null;
    return await new Promise((resolve) => {
      const input = doc.createElement("input");
      input.type = "file";
      input.webkitdirectory = true;
      input.multiple = true;
      input.hidden = true;
      if (typeof input.setAttribute === "function") {
        try {
          input.setAttribute("webkitdirectory", "");
        } catch {
          // Attribute name is non-standard in some DOM typings; the property above suffices.
        }
      }
      if (input.style) input.style.display = "none";
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        if (typeof input.remove === "function") input.remove();
        resolve(value);
      };
      if (typeof input.addEventListener === "function") {
        input.addEventListener("change", () => finish(Array.from(input.files ?? [])));
        input.addEventListener("cancel", () => finish(null));
      } else {
        input.onchange = () => finish(Array.from(input.files ?? []));
      }
      const parent = doc.body ?? doc.documentElement;
      if (parent && typeof parent.append === "function") parent.append(input);
      if (typeof input.click === "function") input.click();
      else finish(null);
    });
  }

  function finishPick(source) {
    const check = inspectInstallNames(source.dir, source.names);
    const result = { ...check, files: summarizeNames(source.names) };
    lastSource = source;
    lastCheck = result;
    return result;
  }

  /**
   * Chromium's File System Access folder picker on Windows refuses folders that hold system-attribute files
   * ("... can't open this folder because it contains system files"), which many game installs under Steam,
   * Battle.net or a mod do. The webkitdirectory input has no such blocklist and reads the same folder.
   * Electrobun's preload supplies its own native folder picker (no blocklist), and bridges file inputs to a
   * file-only dialog, so it keeps showDirectoryPicker.
   */
  function isWindowsBrowser() {
    if (typeof deps.isWindows === "boolean") return deps.isWindows;
    const g = globalThis;
    if (
      typeof g.__electrobunSendToHost === "function" ||
      g.__d2sElectrobunReplay ||
      typeof g.__d2sElectrobunSignIn === "function" ||
      g.__d2sShellUpdate
    ) {
      return false;
    }
    const nav = deps.navigator ?? g.navigator;
    const hints = [nav?.userAgentData?.platform, nav?.platform, nav?.userAgent];
    return hints.some((value) => typeof value === "string" && /win/i.test(value));
  }

  async function pickFolder() {
    if (typeof deps.pickFolder === "function") {
      const result = await deps.pickFolder();
      if (result && result.source) lastSource = result.source;
      if (result) lastCheck = result;
      return result;
    }

    const picker = deps.showDirectoryPicker ?? globalThis.showDirectoryPicker;
    if (typeof picker === "function" && !isWindowsBrowser()) {
      let fallback = false;
      let handle = null;
      try {
        handle = await picker.call(globalThis);
      } catch (err) {
        if (err?.name === "AbortError") return null;
        if (err?.name === "SecurityError" || err?.name === "NotAllowedError" || err?.name === "TypeError") {
          fallback = true;
        } else {
          return failedCheck("", String(err?.message ?? err ?? FAILED_READ_MESSAGE));
        }
      }
      if (!fallback) {
        if (!handle) return null;
        try {
          return finishPick(await sourceFromHandle(handle));
        } catch {
          return failedCheck(handle?.name ?? "", FAILED_READ_MESSAGE);
        }
      }
    }

    const files = await pickInputFiles();
    if (!files || files.length === 0) return null;
    const source = sourceFromInput(files);
    if (!source) return null;
    return finishPick(source);
  }

  async function prepare(dir) {
    if (typeof deps.prepare === "function") return await deps.prepare(dir);
    return false;
  }

  async function resolveSource(dir) {
    if (deps.source !== undefined && deps.source !== null) {
      const value = typeof deps.source === "function" ? await deps.source(dir) : deps.source;
      const source = await normalizeSource(value);
      if (!source) throw new Error("setup-deps: no input source");
      return source;
    }
    if (dir && typeof dir === "object") {
      if (typeof dir.getDirectoryHandle === "function") {
        return await sourceFromHandle(dir, { tolerateListError: true });
      }
      const source = await normalizeSource(dir);
      if (source) return source;
    }
    if (lastSource && (dir === undefined || dir === null || dir === lastSource.dir)) return lastSource;
    throw new Error("setup-deps: pick the Diablo II folder again before extracting");
  }

  async function resolveRoot() {
    if (typeof deps.root === "function") return await deps.root();
    if (deps.root) return deps.root;
    const storage = globalThis.navigator?.storage;
    if (storage && typeof storage.getDirectory === "function") return await storage.getDirectory();
    throw new Error("setup-deps: OPFS is not available in this browser");
  }

  function makeWorker() {
    const url = deps.workerUrl ?? DEFAULT_WORKER_URL;
    const options = { type: "module" };
    if (typeof deps.createWorker === "function") return deps.createWorker(url, options);
    const WorkerCtor = deps.Worker ?? globalThis.Worker;
    if (typeof WorkerCtor !== "function") throw new Error("setup-deps: Web Workers are not available");
    return new WorkerCtor(url, options);
  }

  function startBrokerLoop(view, source) {
    const setIntervalFn = deps.setInterval ?? globalThis.setInterval;
    const clearIntervalFn = deps.clearInterval ?? globalThis.clearInterval;
    const intervalMs = deps.brokerIntervalMs ?? 4;
    const forcePolling =
      deps.brokerIntervalMs !== undefined ||
      typeof deps.setInterval === "function" ||
      typeof deps.clearInterval === "function";
    let stopped = false;
    let busy = false;
    const tick = async () => {
      if (stopped || busy) return;
      if (Atomics.load(view.i32, 0) !== STATE_REQUEST) return;
      busy = true;
      try {
        await handleBrokerRequest(view, source);
      } catch {
        // handleBrokerRequest already converts source errors into responses.
      } finally {
        busy = false;
      }
    };
    if (!forcePolling && typeof Atomics.waitAsync === "function") {
      let closed = false;
      const pump = async () => {
        while (!closed) {
          const state = Atomics.load(view.i32, 0);
          if (state === STATE_REQUEST) {
            await tick();
            continue;
          }
          const wait = Atomics.waitAsync(view.i32, 0, state);
          if (wait.async) await wait.value;
          else await Promise.resolve();
        }
      };
      void pump();
      return {
        tick,
        stop() {
          if (stopped) return;
          stopped = true;
          closed = true;
          Atomics.notify(view.i32, 0);
        },
      };
    }
    const timer = setIntervalFn(() => {
      void tick();
    }, intervalMs);
    return {
      tick,
      stop() {
        if (stopped) return;
        stopped = true;
        clearIntervalFn(timer);
      },
    };
  }

  async function extract(dir, onProgress) {
    if (activeRun) throw new Error("setup-deps: an extraction is already running");
    const emit =
      typeof onProgress === "function"
        ? onProgress
        : typeof deps.onProgress === "function"
          ? deps.onProgress
          : () => {};

    await requestPersistentStorage();
    const source = await resolveSource(dir);
    const root = await resolveRoot();
    const build = resolveBuild();
    const extractor = resolveExtractor();
    const extractParts = resolveExtractParts();
    const partTable = extractParts?.parts ?? null;

    const suppliedGen = deps.gen ?? deps.options?.gen;
    const names = Array.isArray(deps.names) ? deps.names.map((name) => String(name)) : [];
    let gen;
    if (suppliedGen !== undefined && suppliedGen !== null) {
      if (typeof suppliedGen !== "string") throw new TypeError("setup-deps: gen must be a string");
      gen = suppliedGen;
    } else {
      // Part fingerprints only cover this build's extractor code, not the picked
      // install's content. Re-extracting is always a fresh extraction into a new
      // generation (the old one stays active until the new one is complete), so
      // a D2R patch, a new class part, or a previous failed Warlock part is
      // actually picked up when the player presses Extract.
      gen = await newGeneration(root, { build });
    }

    const includeMusic = deps.includeMusic ?? deps.options?.includeMusic ?? true;
    const compression = deps.compression ?? deps.options?.compression ?? "fast";
    const laneOptions = resolveExtractionParallelism(deps);
    const sabSize = deps.sabSize ?? DEFAULT_SAB_SIZE;
    // Browsers that disable or block SharedArrayBuffer (privacy modes, embedded
    // views, old releases) still extract from the picked files: the worker then
    // reads them itself with FileReaderSync, single-threaded, with no broker.
    const canShare =
      Boolean(deps.sab) ||
      typeof deps.createSab === "function" ||
      typeof globalThis.SharedArrayBuffer === "function";
    const direct = deps.direct === true || !canShare;
    let sab = null;
    let directEntries = null;
    const brokers = new Set();
    let openBroker = null;
    if (direct) {
      directEntries = await collectDirectEntries(source);
      if (!directEntries) {
        throw new Error(
          "SharedArrayBuffer is not available in this browser, and this folder cannot be read without it. Open the setup page in desktop Chrome, Edge, Firefox or Safari, or use the desktop app.",
        );
      }
    } else {
      if (deps.sab) sab = deps.sab;
      else if (typeof deps.createSab === "function") sab = deps.createSab(sabSize);
      else sab = new SharedArrayBuffer(sabSize);
      const view = createView(sab);
      Atomics.store(view.i32, 0, STATE_IDLE);
      openBroker = (brokerSab) => {
        const loop = startBrokerLoop(createView(brokerSab), source.dirSource);
        brokers.add(loop);
        return loop;
      };
      openBroker(sab);
    }
    const startedAt = now();

    let worker;
    try {
      worker = makeWorker();
    } catch (err) {
      for (const loop of brokers) loop.stop();
      brokers.clear();
      throw err;
    }

    const run = { cancel: null };
    activeRun = run;

    return await new Promise((resolve, reject) => {
      let settled = false;
      let cancelled = false;
      let finalizing = false;

      function releaseWorker() {
        for (const loop of brokers) loop.stop();
        brokers.clear();
        try {
          if (typeof worker.terminate === "function") worker.terminate();
        } catch {
          // Worker may already be gone.
        }
      }

      function cleanup() {
        releaseWorker();
        if (activeRun === run) activeRun = null;
      }

      function resolveOnce(value) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      }

      function rejectOnce(err) {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }

      run.cancel = () => {
        if (cancelled || settled || finalizing) return;
        cancelled = true;
        emit({ type: "cancelled" });
        resolveOnce({ cancelled: true });
      };

      const handleMessage = async (raw) => {
        if (cancelled || settled || !raw || typeof raw !== "object") return;
        if (raw.type === "broker-open") {
          if (!openBroker) {
            rejectOnce(new Error("setup-deps: direct extraction worker requested a broker"));
            return;
          }
          if (!raw.sab) {
            rejectOnce(new Error("setup-deps: broker-open message is missing sab"));
            return;
          }
          try {
            openBroker(raw.sab);
          } catch (err) {
            rejectOnce(err);
          }
          return;
        }
        if (raw.type === "progress") {
          const inner = raw.message && typeof raw.message === "object" ? raw.message : raw;
          emit(inner);
          return;
        }
        if (raw.type === "error") {
          const message =
            typeof raw.message === "string" && raw.message ? raw.message : "extraction failed";
          rejectOnce(new Error(message));
          return;
        }
        if (raw.type !== "done") return;
        // Once the worker finishes writing, hashing and activation must run to
        // completion: cancelling now would leave the new generation half-owned.
        finalizing = true;
        emit({ type: "finalizing" });
        // The worker is finished writing and still holds its output map (and
        // any pending state); let it go before hashing reads every file back.
        releaseWorker();

        const finalGen = typeof raw.gen === "string" && raw.gen ? raw.gen : gen;
        let result;
        try {
          const { manifestHash: hash } = await hashGeneration(root, finalGen, { sha256: deps.sha256 });
          if (cancelled || settled) return;
          let partStamp = null;
          if (partTable) {
            partStamp = {};
            for (const name of Object.keys(partTable)) {
              if (names.length === 0 || names.includes(name)) {
                const fingerprint = partTable[name]?.fingerprint;
                if (typeof fingerprint === "string") partStamp[name] = fingerprint;
              }
            }
          }
          const active = await activate(root, {
            gen: finalGen,
            build,
            manifestHash: hash,
            ...(extractor ? { extractor } : {}),
            ...(partStamp ? { parts: partStamp } : {}),
          });
          result = { ...raw, gen: finalGen, manifestHash: hash, active };
          void notifyOpfsChanged();
        } catch (err) {
          rejectOnce(err);
          return;
        }
        if (cancelled || settled) return;
        const seconds = Math.round((now() - startedAt) / 100) / 10;
        emit({ type: "done", seconds });
        resolveOnce(result);
        // Attest the successful local extraction off the critical path: done
        // and resolution never wait on the network, and any failure/rejection
        // is swallowed so attestation can never fail or stall setup.
        try {
          const attest = postAttest({
            fetch: deps.fetch ?? globalThis.fetch,
            base: resolveApiBase(),
            build,
            token: resolveAttestToken(),
            manifestHash: result.manifestHash,
            installKind: deps.installKind ?? "browser",
            now,
          });
          if (attest && typeof attest.catch === "function") attest.catch(() => {});
        } catch {
          // Attestation is advisory; ignore any failure.
        }
      };

      const onMessage = (event) => {
        void handleMessage(unwrapWorkerMessage(event));
      };
      const onError = (event) => {
        const message = event?.message ?? event?.error?.message ?? "extraction worker failed";
        rejectOnce(new Error(String(message)));
      };

      if (typeof worker.addEventListener === "function") {
        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);
      } else {
        worker.onmessage = onMessage;
        worker.onerror = onError;
      }

      try {
        const message = {
          type: "start",
          source: source.kind === "input" ? "input" : "dir",
          names,
          gen,
          options: direct
            ? { gen, includeMusic, compression, workers: false, lanes: 0 }
            : { gen, includeMusic, compression, ...laneOptions },
        };
        if (direct) message.files = directEntries;
        else message.sab = sab;
        worker.postMessage(message);
      } catch (err) {
        rejectOnce(err);
      }
    });
  }

  function cancel() {
    if (activeRun && typeof activeRun.cancel === "function") activeRun.cancel();
  }

  function navigate(path) {
    if (typeof deps.navigate === "function") return deps.navigate(path);
    const location = globalThis.location;
    if (location && typeof location.assign === "function") return location.assign(path);
    throw new Error("setup-deps: navigation is not available");
  }

  function play() {
    return navigate("/play/");
  }

  // REPORT: the browser/Electrobun page posts to the site's endpoint itself, answering the main.cjs shape
  // ({ status, error }) the game and the setup failure screen expect.
  async function report(body) {
    if (typeof deps.report === "function") return deps.report(body);
    const fetcher = deps.fetch ?? globalThis.fetch;
    if (typeof fetcher !== "function") return { status: null, error: null };
    try {
      const response = await fetcher("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      const error = response.ok ? null : /^\{"error":"([a-z_]{1,32})"\}$/.exec((await response.text().catch(() => "")).trim())?.[1] ?? null;
      return { status: response.status, error };
    } catch {
      return { status: null, error: null };
    }
  }

  return { state, pickFolder, prepare, extract, cancel, play, report, navigate };
}
