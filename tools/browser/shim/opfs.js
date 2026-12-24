// OPFS helpers for the /d2 tree: path mapping, manifest marker, file access.
// MANIFEST_PATH is written last after all data files so a half-written tree has
// no marker (OPFS has no atomic rename).

export const MANIFEST_PATH = "d2/.d2s-manifest.json";

// Optional account-backed source config (written by the online integration):
// { api: "https://server", manifestHash: "...", token: "..." }.
export const ACCOUNT_CONFIG_PATH = "d2/.d2s-account.json";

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
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

export function contentTypeFor(path) {
  const clean = String(path).split(/[?#]/, 1)[0];
  const dot = clean.lastIndexOf(".");
  const slash = clean.lastIndexOf("/");
  const ext = dot > slash ? clean.slice(dot).toLowerCase() : "";
  return TYPES[ext] ?? "application/octet-stream";
}

/**
 * Map a /d2 URL path into the OPFS tree: "/d2/items.json" -> "d2/items.json".
 * Throws on paths outside /d2 or containing traversal/NUL.
 */
export function d2OpfsPath(urlPath) {
  if (typeof urlPath !== "string") throw new TypeError("d2OpfsPath: urlPath must be a string");
  const raw = urlPath.split(/[?#]/, 1)[0];
  if (!raw.startsWith("/d2/")) throw new Error(`d2OpfsPath: not a /d2 path: ${urlPath}`);
  let rest;
  try {
    rest = decodeURIComponent(raw.slice("/d2/".length));
  } catch {
    throw new Error(`d2OpfsPath: invalid encoding: ${urlPath}`);
  }
  if (!rest || rest.includes("\0")) throw new Error(`d2OpfsPath: invalid path: ${urlPath}`);
  const parts = rest.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`d2OpfsPath: path traversal rejected: ${urlPath}`);
  }
  return `d2/${parts.join("/")}`;
}

/** True for data JSON URLs (.json); those always come from the network, never OPFS. */
export function isDataJson(urlPath) {
  if (typeof urlPath !== "string") return false;
  const path = urlPath.split(/[?#]/, 1)[0];
  return path.endsWith(".json");
}

function validateRelPath(relPath) {
  if (typeof relPath !== "string" || !relPath || relPath.includes("\0") || relPath.startsWith("/")) {
    throw new Error(`opfs: invalid path: ${relPath}`);
  }
  const parts = relPath.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`opfs: path traversal rejected: ${relPath}`);
  }
  return parts;
}

async function dirHandleFor(root, parts, create) {
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}

/** Get a File for a relative OPFS path; throws NotFoundError when absent. */
export async function readOpfsFile(root, relPath) {
  const parts = validateRelPath(relPath);
  const dir = await dirHandleFor(root, parts.slice(0, -1), false);
  const handle = await dir.getFileHandle(parts.at(-1));
  return handle.getFile();
}

/** Write a file at a relative OPFS path, creating parent directories. */
export async function writeOpfsFile(root, relPath, data) {
  const parts = validateRelPath(relPath);
  const dir = await dirHandleFor(root, parts.slice(0, -1), true);
  const handle = await dir.getFileHandle(parts.at(-1), { create: true });
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

async function manifestFile(root) {
  const parts = MANIFEST_PATH.split("/");
  if (typeof root.getDirectoryHandle === "function") {
    // Real OPFS handles (and nested fakes).
    const dir = await dirHandleFor(root, parts.slice(0, -1), false);
    return (await dir.getFileHandle(parts.at(-1))).getFile();
  }
  // Flat fake root (tests) that accepts the whole path.
  return (await root.getFileHandle(MANIFEST_PATH)).getFile();
}

/** Read the OPFS manifest marker as parsed JSON, or null when absent/invalid. */
export async function readManifest(root) {
  try {
    const file = await manifestFile(root);
    const text = await file.text();
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Write the OPFS manifest marker (call LAST, after every data file). */
export async function writeManifest(root, manifest) {
  if (!manifest || typeof manifest !== "object") throw new TypeError("writeManifest: manifest object required");
  await writeOpfsFile(root, MANIFEST_PATH, JSON.stringify(manifest));
  return manifest;
}
