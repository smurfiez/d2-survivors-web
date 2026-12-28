// Pathname -> static file mapping for the dev harness.
// Root is the repo; the served web bundle and data dir are configurable.
import fs from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".otf": "font/otf",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".gz": "application/gzip",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};
export const contentType = (file) => TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";

/** Safe join under `base`; null if the path escapes it. */
export function safeJoin(base, rel) {
  if (typeof rel !== "string" || rel.includes("\0") || rel.includes("\\")) return null;
  const parts = rel.split("/");
  if (parts.some((s) => s === "..")) return null;
  const clean = parts.filter((s) => s && s !== ".").join("/");
  const full = path.join(base, clean);
  const resolved = path.resolve(full);
  if (resolved !== path.resolve(base) && !resolved.startsWith(path.resolve(base) + path.sep)) return null;
  return resolved;
}

/**
 * @param {string} pathname URL pathname
 * @param {{webDir: string, dataDir?: string|null, kitDir?: string|null, shimDir?: string|null, libDir?: string|null}} opts
 *   `dataDir` is accepted for backwards compatibility but ignored: /d2/* is
 *   served only by the service worker from the active OPFS generation.
 * @returns {{file: string, type: string} | null}
 */
export function resolveRoute(pathname, opts) {
  const { webDir, kitDir = null, shimDir = null, libDir = null } = opts;
  let rel = null;
  let base = webDir;

  if (pathname === "/") return { file: path.join(webDir, "play/index.html"), type: "text/html; charset=utf-8" };

  // The website's old setup page is obsolete: the fork serves /setup.html from
  // the source-built desktop setup (Pages _redirects sends /play/setup.html to
  // /setup). Never serve a stale play/setup.html from the web tree.
  if (pathname === "/play/setup.html" || pathname === "/play/setup") return null;

  if (pathname === "/play" || pathname === "/play/") rel = "play/index.html";
  else if (pathname.startsWith("/play/")) rel = pathname.slice(1);
  else if (pathname.startsWith("/assets/")) rel = pathname.slice(1);
  else if (pathname.startsWith("/download/") || pathname.startsWith("/wiki/")) rel = pathname.slice(1);
  else if (pathname === "/extract-worker.cjs" && opts.extractWorker) {
    return { file: opts.extractWorker, type: contentType(opts.extractWorker) };
  } else if (pathname.startsWith("/kit/") && kitDir) { base = kitDir; rel = pathname.slice("/kit/".length); }
  else if (pathname === "/import/worker.js" && shimDir) {
    base = shimDir;
    rel = "import-worker.js";
  } else if ((pathname === "/boot.js" || pathname === "/sw.js") && shimDir) {
    base = shimDir;
    rel = pathname.slice(1);
  } else if (pathname.startsWith("/shim/") && shimDir) {
    // /shim/<x> maps to <shimDir>/<x> (e.g. /shim/index.js -> shim/index.js).
    base = shimDir;
    rel = pathname.slice("/shim/".length);
  } else if (pathname.startsWith("/lib/") && libDir) {
    base = libDir;
    rel = pathname.slice("/lib/".length);
  } else {
    // root-level files of the web tree (favicon, manifest.json, fonts-*, ...)
    if (!/^\/(favicon[^/]*|icon-[^/]+|apple-touch-icon\.png|manifest\.json|changelog\.json|site\.json|robots\.txt|sitemap\.xml|llms\.txt|LICENSE\.txt)$/.test(pathname)
        && !/^\/(fonts-ko|fonts-zh|fonts-zh-tw)\//.test(pathname)) return null;
    rel = pathname.slice(1);
  }

  const full = safeJoin(base, rel);
  if (!full) return null;
  try {
    let stat = fs.statSync(full);
    if (stat.isDirectory()) {
      const index = path.join(full, "index.html");
      if (!fs.existsSync(index)) return null;
      return { file: index, type: contentType(index) };
    }
    if (!stat.isFile()) return null;
  } catch {
    return null;
  }
  return { file: full, type: contentType(full) };
}
