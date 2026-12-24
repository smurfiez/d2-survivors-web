// Account file sync: manifest builder/verifier, archive export/import, local-first choice.
// Data JSONs always come from the server; only assets go into the archive.

import { readZip, writeZip } from "../lib/zip.mjs";

const utf8Encoder = new TextEncoder();

/**
 * True for asset paths (anything that is not a `.json` data file, case-insensitive).
 * @param {string} path
 * @returns {boolean}
 */
export function isAssetPath(path) {
  return typeof path === "string" && !/\.json$/i.test(path);
}

async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashLines(lines) {
  const data = utf8Encoder.encode(lines.join("\n"));
  return sha256Hex(data);
}

function manifestLines(entries) {
  return entries
    .map((e) => `${e.path}\0${e.size}\0${e.sha256}`)
    .sort();
}

/**
 * Build a manifest over every file: per-file size + sha256, plus a sha256 over
 * the sorted `path\0size\0sha256` lines (order-independent).
 * @param {Map<string, Uint8Array>} files
 * @returns {Promise<{ entries: Array<{ path: string, size: number, sha256: string }>, hash: string }>}
 */
export async function buildManifest(files) {
  if (!(files instanceof Map)) throw new TypeError("buildManifest: files must be a Map");
  const entries = [];
  for (const [path, data] of files) {
    if (typeof path !== "string" || !path) throw new TypeError("buildManifest: invalid path");
    if (!(data instanceof Uint8Array)) throw new TypeError(`buildManifest: ${path} must be a Uint8Array`);
    entries.push({ path, size: data.byteLength, sha256: await sha256Hex(data) });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const hash = await hashLines(manifestLines(entries));
  return { entries, hash };
}

/**
 * Verify files against a manifest: same paths/sizes/sha256s and same manifest hash.
 * @param {{ entries?: Array<{ path: string, size: number, sha256: string }>, hash?: string }} manifest
 * @param {Map<string, Uint8Array>} files
 * @returns {Promise<boolean>}
 */
export async function verifyArchive(manifest, files) {
  if (!manifest || !Array.isArray(manifest.entries) || typeof manifest.hash !== "string") return false;
  if (!(files instanceof Map)) return false;
  try {
    const actual = await buildManifest(files);
    if (actual.hash !== manifest.hash) return false;
    if (actual.entries.length !== manifest.entries.length) return false;
    for (let i = 0; i < actual.entries.length; i++) {
      const a = actual.entries[i];
      const b = manifest.entries[i];
      if (!b || a.path !== b.path || a.size !== b.size || a.sha256 !== b.sha256) return false;
    }
    // Re-hash the supplied entries so a tampered manifest cannot pass on a matching files set.
    const expectedHash = await hashLines(manifestLines(manifest.entries));
    return expectedHash === manifest.hash;
  } catch {
    return false;
  }
}

/**
 * Pick the asset source. Local OPFS always wins when present; JSONs are never local.
 * @param {{ manifestHash: string } | null} local
 * @param {{ manifestHash: string } | null} account
 * @returns {"local" | "account" | "none"}
 */
export function chooseDataSource(local, account) {
  if (local && local.manifestHash) return "local";
  if (account && account.manifestHash) return "account";
  return "none";
}

/**
 * Export an archive containing only asset files (JSONs never leave local memory).
 * @param {Map<string, Uint8Array>} files
 * @returns {Uint8Array}
 */
export function exportArchive(files) {
  if (!(files instanceof Map)) throw new TypeError("exportArchive: files must be a Map");
  const entries = [];
  for (const [path, data] of files) {
    if (!isAssetPath(path)) continue;
    entries.push({ name: path, data });
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return writeZip(entries);
}

/**
 * Import an archive into a path -> bytes map.
 * @param {Uint8Array} bytes
 * @returns {Promise<Map<string, Uint8Array>>}
 */
export async function importArchive(bytes) {
  const entries = await readZip(bytes);
  const files = new Map();
  for (const { name, data } of entries) {
    if (!name || name.endsWith("/")) continue;
    files.set(name, data);
  }
  return files;
}
