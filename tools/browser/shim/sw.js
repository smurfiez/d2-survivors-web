// Service worker: answers same-origin /d2/* requests from the active OPFS
// generation only. active.json -> d2/<gen>/<path>; no active pointer, no
// network pass-through: a miss is 404 (fail closed). Data JSONs are part of the
// generation and are served the same way as assets.
//
// Classic (non-module) worker: the stock bundle registers sw.js without
// { type: "module" } and our initShim registers it the same way, so the OPFS
// path helpers from shim/opfs.js are inlined here instead of statically
// imported. Keep in sync with shim/opfs.js.

// build-web stamps the offline shell manifest over this line (local dev and
// tests keep null, which leaves only the /d2/* OPFS path active).
const APP_SHELL_MANIFEST = null;

const CACHE_PREFIX = "d2s-shell-";
const NAV_TIMEOUT_MS = 2500;
const PRECACHE_CONCURRENCY = 6;
const NEVER_CACHE_PREFIXES = ["/d2/", "/v1/", "/auth/", "/ws-"];
const NEVER_CACHE_PATHS = new Set(["/build.json", "/sw.js", "/changelog.json", "/site.json"]);

const TYPES = {
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".gz": "application/gzip",
  ".zip": "application/zip",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
};

function contentTypeFor(path) {
  const clean = String(path).split(/[?#]/, 1)[0];
  const dot = clean.lastIndexOf(".");
  const slash = clean.lastIndexOf("/");
  const ext = dot > slash ? clean.slice(dot).toLowerCase() : "";
  return TYPES[ext] ?? "application/octet-stream";
}

function d2OpfsPath(urlPath) {
  if (typeof urlPath !== "string") throw new TypeError("d2OpfsPath: urlPath must be a string");
  const raw = urlPath.split(/[?#]/, 1)[0];
  if (!raw.startsWith("/d2/")) throw new Error(`d2OpfsPath: not a /d2 path: ${urlPath}`);
  let rest;
  try {
    rest = decodeURIComponent(raw.slice("/d2/".length));
  } catch {
    throw new Error(`d2OpfsPath: invalid encoding: ${urlPath}`);
  }
  if (!rest || rest.includes("\0") || rest.includes("\\")) {
    throw new Error(`d2OpfsPath: invalid path: ${urlPath}`);
  }
  const parts = rest.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`d2OpfsPath: path traversal rejected: ${urlPath}`);
  }
  return parts.join("/");
}

const GEN_RE = /^g-[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$/;

function genPath(gen) {
  if (typeof gen !== "string" || !GEN_RE.test(gen)) {
    throw new Error(`opfs: invalid generation: ${gen}`);
  }
  return `d2/${gen}`;
}

function validateRelPath(relPath) {
  if (
    typeof relPath !== "string" ||
    !relPath ||
    relPath.includes("\0") ||
    relPath.includes("\\") ||
    relPath.startsWith("/")
  ) {
    throw new Error(`opfs: invalid path: ${relPath}`);
  }
  const parts = relPath.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`opfs: path traversal rejected: ${relPath}`);
  }
  return parts;
}

async function readOpfsFile(root, relPath) {
  const parts = validateRelPath(relPath);
  let dir = root;
  for (const part of parts.slice(0, -1)) {
    dir = await dir.getDirectoryHandle(part, { create: false });
  }
  const handle = await dir.getFileHandle(parts.at(-1));
  return handle.getFile();
}

function validateActive(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { build, manifestHash, gen, at } = value;
  if (typeof gen !== "string" || !GEN_RE.test(gen)) return null;
  if (typeof build !== "string") return null;
  if (typeof manifestHash !== "string") return null;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  return { build, manifestHash, gen, at };
}

const D2_READ_RETRY_DELAYS_MS = [25, 50, 100];

async function readActive(root) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const file = await readOpfsFile(root, "d2/active.json");
      return validateActive(JSON.parse(await file.text()));
    } catch (err) {
      const name = err && typeof err.name === "string" ? err.name : "Error";
      if (name === "NotFoundError" || name === "SyntaxError") return null;
      if (attempt === 3) return null;
      await new Promise((resolve) => setTimeout(resolve, D2_READ_RETRY_DELAYS_MS[attempt] ?? 0));
    }
  }
  return null;
}

const notFound = () =>
  new Response("not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

// The Android shell serves the game's /d2/* tree from its app-private
// filesDir/d2 store through WebViewClient/ServiceWorkerClient interception.
// Its WebView has no OPFS generation, so this worker must let those requests
// pass through to the native interception instead of answering them from an
// empty OPFS root.
function isAndroidShell() {
  try {
    if (typeof navigator === "undefined") return false;
    const ua = String(navigator.userAgent || "");
    // WebSettings.setUserAgentString adds the app suffix to page requests, but
    // the service worker's navigator.userAgent only carries WebView's own
    // "; wv)" marker. Match both so the shell is recognised in either context.
    return /D2SurvivorsAndroid\//.test(ua) || /;\s*wv\)/i.test(ua);
  } catch {
    return false;
  }
}

// Active generation record plus directory handles, reused across /d2/* requests.
// Cleared on activate, on the d2s-opfs-changed message, and on any read miss.
let d2Cache = null;

function invalidateD2Cache() {
  d2Cache = null;
}

async function getD2Generation() {
  if (d2Cache) return d2Cache;
  const root = await navigator.storage.getDirectory();
  const active = await readActive(root);
  if (!active) return null;
  const state = { root, active, dirs: new Map([["", root]]) };
  d2Cache = state;
  return state;
}

async function readCachedD2File(state, rel) {
  const parts = validateRelPath(`${genPath(state.active.gen)}/${rel}`);
  let dir = state.dirs.get("");
  let dirKey = "";
  for (const part of parts.slice(0, -1)) {
    dirKey = dirKey ? `${dirKey}/${part}` : part;
    let next = state.dirs.get(dirKey);
    if (!next) {
      next = await dir.getDirectoryHandle(part, { create: false });
      state.dirs.set(dirKey, next);
    }
    dir = next;
  }
  const handle = await dir.getFileHandle(parts.at(-1));
  return handle.getFile();
}

async function loadD2File(rel) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const wasCached = d2Cache !== null;
    try {
      const state = await getD2Generation();
      if (!state) {
        d2Cache = null;
        return null;
      }
      return await readCachedD2File(state, rel);
    } catch {
      d2Cache = null;
      if (!wasCached) return null;
    }
  }
  return null;
}

function parseRangeHeader(header, size) {
  if (header === null || header === undefined) return { kind: "none" };
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match) return { kind: "none" };
  const [, rawStart, rawEnd] = match;
  if (rawStart === "" && rawEnd === "") return { kind: "none" };
  if (rawStart === "") {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0 || size <= 0) {
      return { kind: "unsatisfiable" };
    }
    return { kind: "range", start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(rawStart);
  if (!Number.isFinite(start)) return { kind: "none" };
  if (start >= size) return { kind: "unsatisfiable" };
  let end = rawEnd === "" ? size - 1 : Number(rawEnd);
  if (!Number.isFinite(end)) return { kind: "none" };
  if (end < start) return { kind: "unsatisfiable" };
  end = Math.min(end, size - 1);
  return { kind: "range", start, end };
}

async function handleD2Asset(pathname, request) {
  let rel;
  try {
    rel = d2OpfsPath(pathname);
  } catch {
    return notFound();
  }
  const file = await loadD2File(rel);
  if (!file) return notFound();
  const size = Number(file.size) || 0;
  const rangeHeader = request?.headers?.get?.("range");
  const range = parseRangeHeader(rangeHeader, size);
  const baseHeaders = {
    "content-type": contentTypeFor(pathname),
    "accept-ranges": "bytes",
  };
  if (range.kind === "unsatisfiable") {
    return new Response("range not satisfiable", {
      status: 416,
      headers: {
        ...baseHeaders,
        "content-range": `bytes */${size}`,
        "content-length": "0",
      },
    });
  }
  if (range.kind === "range") {
    const chunk = file.slice(range.start, range.end + 1);
    return new Response(chunk, {
      status: 206,
      headers: {
        ...baseHeaders,
        "content-range": `bytes ${range.start}-${range.end}/${size}`,
        "content-length": String(range.end - range.start + 1),
      },
    });
  }
  return new Response(file, {
    status: 200,
    headers: {
      ...baseHeaders,
      "content-length": String(size),
    },
  });
}

function isShellNavigation(pathname) {
  return (
    pathname === "/play" ||
    pathname === "/play/" ||
    pathname === "/play/index.html" ||
    pathname === "/setup" ||
    pathname === "/setup/" ||
    pathname === "/setup.html" ||
    pathname === "/shim/sync" ||
    pathname === "/shim/sync.html"
  );
}

function isShellAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/shim/") ||
    pathname === "/boot.js" ||
    pathname === "/import/worker.js"
  );
}

function shellCacheKey(url) {
  return `${url.pathname}${url.search}`;
}

function fetchWithNavigationTimeout(request, init) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("navigation network timeout"));
    }, NAV_TIMEOUT_MS);
    Promise.resolve()
      .then(() => fetch(request, init))
      .then(
        (response) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(response);
        },
        (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        },
      );
  });
}

function precacheTypeFor(url) {
  const path = String(url).split(/[?#]/, 1)[0];
  if (path === "/play" || path === "/play/" || path.endsWith(".html")) return "text/html";
  const dot = path.lastIndexOf(".");
  const ext = dot > path.lastIndexOf("/") ? path.slice(dot).toLowerCase() : "";
  if (ext === ".js" || ext === ".mjs") return "javascript";
  if (ext === ".css") return "text/css";
  if (ext === ".json") return "json";
  if (ext === ".woff2" || ext === ".woff") return "font/";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".ico") return "image/x-icon";
  if (ext === ".wasm") return "application/wasm";
  return null;
}

function hasPrecacheType(url, response) {
  const expected = precacheTypeFor(url);
  if (!expected) return true;
  let contentType = "";
  try {
    contentType = String(response.headers.get("content-type") ?? "").toLowerCase();
  } catch {
    return false;
  }
  if (!contentType) return true;
  return expected === "font/" ? contentType.startsWith("font/") : contentType.includes(expected);
}

function requestPath(request) {
  const raw = typeof request === "string" ? request : request?.url ?? "";
  try {
    return new URL(raw, "https://cache.invalid").pathname;
  } catch {
    return "";
  }
}

// An earlier worker could have cached an HTML fallback under a script or
// style URL. Detect that in an older shell cache so the repair worker can
// take over immediately instead of waiting behind a blank page.
async function poisonedShellCache(keepName) {
  let names = [];
  try {
    names = await caches.keys();
  } catch {
    return false;
  }
  for (const name of names) {
    if (!name.startsWith(CACHE_PREFIX) || name === keepName) continue;
    let cache;
    try {
      cache = await caches.open(name);
    } catch {
      continue;
    }
    if (typeof cache.keys !== "function") continue;
    let requests;
    try {
      requests = await cache.keys();
    } catch {
      continue;
    }
    for (const request of requests) {
      const path = requestPath(request);
      if (!/\.(?:js|mjs|css)$/i.test(path)) continue;
      let response = null;
      try {
        response = await cache.match(request);
      } catch {
        response = null;
      }
      if (response && !hasPrecacheType(path, response)) return true;
    }
  }
  return false;
}

function canonicalShellPath(pathname) {
  if (pathname === "/play" || pathname === "/play/index.html") return "/play/";
  if (pathname === "/setup" || pathname === "/setup/") return "/setup.html";
  return pathname;
}

// A navigation request rejects a redirected Response ("a redirected response
// was used for a request whose redirect mode is not 'follow'"): Pages clean
// URLs redirect /setup.html -> /setup and /shim/sync.html -> /shim/sync, and
// the redirected response is what gets cached at the .html URL too. Copy it
// into a plain Response so the navigation loads the page at the requested URL.
function unredirected(response) {
  if (!response || !response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

async function handleShellNavigation(request, url) {
  const canonical = canonicalShellPath(url.pathname);
  const init =
    url.pathname === "/play" ||
    url.pathname === "/play/" ||
    url.pathname === "/play/index.html" ||
    url.pathname === "/setup" ||
    url.pathname === "/setup/" ||
    url.pathname === "/setup.html"
      ? { cache: "no-store" }
      : undefined;
  const cache = await caches.open(APP_SHELL_MANIFEST.cacheName);
  let cached = await cache.match(canonical);
  if (!cached) cached = await caches.match(canonical);
  if (!cached) {
    // Nothing cached for this route: behave like a normal navigation and let
    // the network finish or fail with its real error (no 2.5s shell race).
    return unredirected(await fetch(request, init));
  }
  let networkResponse = null;
  try {
    networkResponse = await fetchWithNavigationTimeout(request, init);
    if (networkResponse && networkResponse.ok) return unredirected(networkResponse);
  } catch {
    // Offline or >2.5s: the cached shell wins.
  }
  return unredirected(cached);
}

async function handleShellAsset(request, url) {
  const cache = await caches.open(APP_SHELL_MANIFEST.cacheName);
  const cached = await cache.match(shellCacheKey(url));
  if (cached) return cached;
  if (url.pathname.startsWith("/shim/")) {
    // Runtime worker/script URLs may carry a stale or absent query; match the
    // cached tagged copy by pathname.
    const byPath = await cache.match(url.pathname, { ignoreSearch: true });
    if (byPath) return byPath;
  }
  return fetch(request);
}

if (typeof self !== "undefined" && typeof self.addEventListener === "function") {
  self.addEventListener("install", (event) => {
    const manifest = APP_SHELL_MANIFEST;
    if (!manifest || !Array.isArray(manifest.urls) || manifest.urls.length === 0) {
      self.skipWaiting();
      return;
    }
    event.waitUntil((async () => {
      const cache = await caches.open(manifest.cacheName);
      let nextIndex = 0;
      let aborted = false;
      const inFlightPuts = new Set();
      try {
        const workerCount = Math.min(PRECACHE_CONCURRENCY, manifest.urls.length);
        const runWorker = async () => {
          while (!aborted) {
            const index = nextIndex;
            nextIndex += 1;
            if (index >= manifest.urls.length) return;
            const url = manifest.urls[index];
            // Always bypass the HTTP cache for the shell: a previously poisoned
            // immutable response (for example an HTML fallback cached under a
            // script URL during a deploy) must never seed the new shell cache.
            const response = await fetch(url, { cache: "reload" });
            if (aborted) return;
            if (!response || !response.ok) {
              throw new Error(`app-shell precache failed for ${url}`);
            }
            if (!hasPrecacheType(url, response)) {
              throw new Error(`app-shell precache failed for ${url}: unexpected content-type`);
            }
            if (aborted) return;
            const putPromise = Promise.resolve(cache.put(url, response));
            inFlightPuts.add(putPromise);
            try {
              await putPromise;
            } finally {
              inFlightPuts.delete(putPromise);
            }
          }
        };
        await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      } catch (err) {
        aborted = true;
        if (inFlightPuts.size > 0) {
          await Promise.allSettled([...inFlightPuts]);
        }
        await caches.delete(manifest.cacheName).catch(() => {});
        throw err;
      }
      // Keep an update waiting behind an already controlled page so the
      // running module graph is never swapped out mid-session. A shell cache
      // poisoned with HTML-as-script is the exception: take over now.
      const poisoned = await poisonedShellCache(manifest.cacheName).catch(() => false);
      if (!self.registration || !self.registration.active || poisoned) self.skipWaiting();
    })());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      invalidateD2Cache();
      const keep = APP_SHELL_MANIFEST && APP_SHELL_MANIFEST.cacheName;
      const poisoned = keep ? await poisonedShellCache(keep).catch(() => false) : false;
      const keys = await caches.keys();
      for (const key of keys) {
        if (key.startsWith(CACHE_PREFIX) && key !== keep) await caches.delete(key);
      }
      await self.clients.claim();
      if (poisoned && typeof self.clients.matchAll === "function") {
        try {
          const windows = await self.clients.matchAll({ type: "window" });
          for (const client of windows) {
            if (client && typeof client.navigate === "function" && client.url) {
              Promise.resolve(client.navigate(client.url)).catch(() => {});
            }
          }
        } catch {
          // Reloading poisoned pages is best-effort; the next visit uses this worker.
        }
      }
    })());
  });

  self.addEventListener("message", (event) => {
    const data = event?.data;
    if (data === "d2s-opfs-changed" || data?.type === "d2s-opfs-changed") {
      invalidateD2Cache();
      return;
    }
    if (data && data.type === "d2s:sw:skipWaiting") {
      self.skipWaiting();
    }
  });

  self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return;
    }
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/d2/")) {
      if (isAndroidShell()) return;
      event.respondWith(handleD2Asset(url.pathname, request));
      return;
    }
    if (!APP_SHELL_MANIFEST) return;
    if (
      NEVER_CACHE_PATHS.has(url.pathname) ||
      NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
    ) {
      return;
    }
    if (isShellNavigation(url.pathname)) {
      event.respondWith(handleShellNavigation(request, url));
    } else if (isShellAsset(url.pathname)) {
      event.respondWith(handleShellAsset(request, url));
    }
  });
}
