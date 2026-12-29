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

async function readActive(root) {
  try {
    const file = await readOpfsFile(root, "d2/active.json");
    return validateActive(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}

const notFound = () =>
  new Response("not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

async function handleD2Asset(pathname) {
  let rel;
  try {
    rel = d2OpfsPath(pathname);
  } catch {
    return notFound();
  }
  try {
    const root = await navigator.storage.getDirectory();
    const active = await readActive(root);
    if (!active) return notFound();
    const file = await readOpfsFile(root, `${genPath(active.gen)}/${rel}`);
    return new Response(file, {
      status: 200,
      headers: {
        "content-type": contentTypeFor(pathname),
        "content-length": String(file.size),
      },
    });
  } catch {
    return notFound();
  }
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

async function handleShellNavigation(request, url) {
  const canonical = url.pathname === "/play" ? "/play/" : url.pathname;
  const init =
    url.pathname === "/play" || url.pathname === "/play/" || url.pathname === "/play/index.html"
      ? { cache: "no-store" }
      : undefined;
  const cache = await caches.open(APP_SHELL_MANIFEST.cacheName);
  let cached = await cache.match(canonical);
  if (!cached) cached = await caches.match(canonical);
  if (!cached) {
    // Nothing cached for this route: behave like a normal navigation and let
    // the network finish or fail with its real error (no 2.5s shell race).
    return fetch(request, init);
  }
  let networkResponse = null;
  try {
    networkResponse = await fetchWithNavigationTimeout(request, init);
    if (networkResponse && networkResponse.ok) return networkResponse;
  } catch {
    // Offline or >2.5s: the cached shell wins.
  }
  return cached;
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
            const reload = url === "/play/" || url.startsWith("/play/") || url.endsWith(".html");
            const response = await fetch(url, reload ? { cache: "reload" } : undefined);
            if (aborted) return;
            if (!response || !response.ok) {
              throw new Error(`app-shell precache failed for ${url}`);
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
      // running module graph is never swapped out mid-session.
      if (!self.registration || !self.registration.active) self.skipWaiting();
    })());
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
      const keep = APP_SHELL_MANIFEST && APP_SHELL_MANIFEST.cacheName;
      const keys = await caches.keys();
      for (const key of keys) {
        if (key.startsWith(CACHE_PREFIX) && key !== keep) await caches.delete(key);
      }
      await self.clients.claim();
    })());
  });

  self.addEventListener("message", (event) => {
    if (event && event.data && event.data.type === "d2s:sw:skipWaiting") {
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
      event.respondWith(handleD2Asset(url.pathname));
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
