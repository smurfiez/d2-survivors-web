// Routes and isolation headers for the desktop setup UI served by the browser
// dev harness. The setup page lives in the repo-local desktop extract at
// extracted/desktop/dist/setup/; COOP/COEP are required there only for the
// SharedArrayBuffer extraction broker and must not leak to /play or the shim.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contentType, safeJoin } from "./routes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Repo-local setup page directory: extracted/desktop/dist/setup/. */
export const SETUP_DIR = path.resolve(HERE, "../../../extracted/desktop/dist/setup");

/** Isolation headers required for SharedArrayBuffer on the setup page only. */
export const SETUP_ISOLATION_HEADERS = Object.freeze({
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
});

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
  if (decoded === "/setup.html") return true;
  if (!decoded.startsWith("/setup/")) return false;
  const rest = decoded.slice("/setup/".length);
  if (rest.includes("\0") || rest.includes("\\")) return false;
  return !rest.split("/").some((part) => part === "." || part === "..");
}

/**
 * Response headers for a URL pathname. COOP/COEP are set for /setup.html and
 * /setup/* only; every other path gets an empty header object.
 * @param {string} pathname
 * @returns {Record<string, string>}
 */
export function headersFor(pathname) {
  return isSetupPath(pathname) ? { ...SETUP_ISOLATION_HEADERS } : {};
}

/**
 * Map /setup.html and /setup/* to files under extracted/desktop/dist/setup/.
 * /setup.html and /setup/ resolve to setup/index.html; traversal, NUL,
 * backslashes and missing files return null.
 * @param {string} pathname
 * @returns {{ file: string, type: string } | null}
 */
export function resolveSetupRoute(pathname) {
  const decoded = decodePathname(pathname);
  if (decoded === null) return null;
  if (decoded !== "/setup.html" && !decoded.startsWith("/setup/")) return null;

  let rel = decoded === "/setup.html" ? "index.html" : decoded.slice("/setup/".length);
  if (rel === "") rel = "index.html";
  if (rel.endsWith("/")) rel += "index.html";
  if (rel.includes("\0") || rel.includes("\\")) return null;

  const parts = rel.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return null;

  const full = safeJoin(SETUP_DIR, rel);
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
