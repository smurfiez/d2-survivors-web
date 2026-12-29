// Service worker: answers same-origin /d2/* requests from the active OPFS
// generation only. active.json -> d2/<gen>/<path>; no active pointer, no
// network pass-through: a miss is 404 (fail closed). Data JSONs are part of the
// generation and are served the same way as assets.
//
// Classic (non-module) worker: the stock bundle registers sw.js without
// { type: "module" } and our initShim registers it the same way, so the OPFS
// path helpers from shim/opfs.js are inlined here instead of statically
// imported. Keep in sync with shim/opfs.js.

// build-web stamps the offline shell manifest over this line (build.js is
// loaded in local dev and tests, where there is no manifest).
const APP_SHELL_MANIFEST = null;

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

if (typeof self !== "undefined" && typeof self.addEventListener === "function") {
  self.addEventListener("install", () => {
    self.skipWaiting();
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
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
    if (!url.pathname.startsWith("/d2/")) return;
    event.respondWith(handleD2Asset(url.pathname));
  });
}
