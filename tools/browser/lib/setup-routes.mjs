// Routes and isolation headers for the setup UI served by the browser dev
// harness. The setup page is built into work/dist/setup/ by
// tools/browser/lib/build-setup-assets.mjs; COOP/COEP are required there (and on its
// extractor worker script, which Chrome blocks under COEP without its own
// header) for the SharedArrayBuffer extraction broker and must not leak to
// /play or other shim scripts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contentType, safeJoin } from "./routes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Repo-local setup page directory: work/dist/setup/. */
export const SETUP_DIR = path.resolve(HERE, "../../../work/dist/setup");

/** Isolation headers required for SharedArrayBuffer on the setup page only. */
export const SETUP_ISOLATION_HEADERS = Object.freeze({
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
});

// The setup page's module worker runs inside the page's cross-origin isolated
// context. Chrome requires the worker script response itself to carry COEP
// (`coep-frame-resource-needs-coep-header` otherwise); keep this to the worker
// entry only - its imported modules must stay unisolated (a COEP module import
// without CORP is blocked).
export const SETUP_WORKER_PATH = "/shim/extract/extractor.worker.js";

// The asset-pack worker and its module are fetched under the setup page's COEP
// context; Chrome requires the worker script response to carry COEP itself
// (`coep-frame-resource-needs-coep-header`). They need no COOP of their own.
export const SETUP_COEP_ONLY_PATHS = Object.freeze([
  "/shim/asset-pack.worker.js",
  "/shim/asset-pack.mjs",
]);

function stripQuery(pathname) {
  if (typeof pathname !== "string") return null;
  const end = pathname.search(/[?#]/);
  return end >= 0 ? pathname.slice(0, end) : pathname;
}

function decodePathname(pathname) {
  const raw = stripQuery(pathname);
  if (raw === null) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function isSetupPath(pathname) {
  const decoded = decodePathname(pathname);
  if (decoded === null) return false;
  if (decoded === "/setup" || decoded === "/setup.html") return true;
  if (!decoded.startsWith("/setup/")) return false;
  const rest = decoded.slice("/setup/".length);
  if (rest.includes("\0") || rest.includes("\\")) return false;
  return !rest.split("/").some((part) => part === "." || part === "..");
}

/**
 * Response headers for a URL pathname. COOP/COEP are set for /setup.html,
 * /setup/* and the setup extractor worker script only; every other path gets
 * an empty header object.
 * @param {string} pathname
 * @returns {Record<string, string>}
 */
export function headersFor(pathname) {
  const decoded = decodePathname(pathname);
  if (decoded === null) return {};
  if (SETUP_COEP_ONLY_PATHS.includes(decoded)) {
    return { "Cross-Origin-Embedder-Policy": "require-corp" };
  }
  if (decoded === SETUP_WORKER_PATH) return { ...SETUP_ISOLATION_HEADERS };
  return isSetupPath(pathname) ? { ...SETUP_ISOLATION_HEADERS } : {};
}

/**
 * Map /setup.html and /setup/* to files under setupDir (default work/dist/setup/).
 * /setup.html and /setup/ resolve to setup/index.html; traversal, NUL,
 * backslashes and missing files return null.
 * @param {string} pathname
 * @returns {{ file: string, type: string } | null}
 */
export function resolveSetupRoute(pathname, setupDir = SETUP_DIR) {
  const decoded = decodePathname(pathname);
  if (decoded === null) return null;
  if (decoded !== "/setup" && decoded !== "/setup.html" && !decoded.startsWith("/setup/")) return null;

  let rel = decoded === "/setup" || decoded === "/setup.html" ? "index.html" : decoded.slice("/setup/".length);
  if (rel === "") rel = "index.html";
  if (rel.endsWith("/")) rel += "index.html";
  if (rel.includes("\0") || rel.includes("\\")) return null;

  const parts = rel.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return null;

  const full = safeJoin(setupDir, rel);
  if (!full) return null;
  try {
    const stat = fs.statSync(full);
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
