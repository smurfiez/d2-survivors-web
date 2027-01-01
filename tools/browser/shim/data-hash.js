// Client-side simulation data hash: the same FNV-1a 64 over the extracted D2
// JSONs that the server and replay kit compute (d2-replay/src/sim/hashTexts.ts).
// Reads the active OPFS generation first, then falls back to /d2/<name> fetches.
import { readOpfsFile, genPath } from "./opfs.js";

export const DATA_FILES = Object.freeze([
  "monster-catalog.json",
  "monsters.json",
  "missiles.json",
  "monster-missiles.json",
  "items.json",
  "itemstats.json",
  "classes.json",
  "hirelings.json",
  "timings.json",
  "scenery.json",
  "tristram.json",
]);

export const HASHED_FILES = Object.freeze([...DATA_FILES, "warlock.json"]);

class Fnv64 {
  lo = 0x84222325;
  hi = 0xcbf29ce4;
  feed(s) {
    for (let i = 0; i < s.length; i++) {
      const lo = (this.lo ^ s.charCodeAt(i)) >>> 0;
      // 64-bit FNV prime 0x100000001b3 = 2^40 + 0x1b3 kept in two 32-bit halves.
      const low = lo * 0x1b3;
      this.hi = (Math.imul(this.hi, 0x1b3) + Math.floor(low / 0x100000000) + ((lo << 8) >>> 0)) >>> 0;
      this.lo = low >>> 0;
    }
  }
  hex() {
    return this.hi.toString(16).padStart(8, "0") + this.lo.toString(16).padStart(8, "0");
  }
}

export function fnv1a64(s) {
  const f = new Fnv64();
  f.feed(s);
  return f.hex();
}

function counts(name, text) {
  if (name !== "warlock.json") return true;
  try {
    return text !== null && JSON.parse(text)?.installed === true;
  } catch {
    return false;
  }
}

function soundless(info) {
  if (!info || typeof info !== "object" || Array.isArray(info)) return info;
  const { sounds: _sounds, ...rest } = info;
  return rest;
}

function played(name, text) {
  if (name !== "hirelings.json") return text;
  try {
    const manifest = JSON.parse(text);
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return text;
    const { sounds: _sounds, ...rest } = manifest;
    const types =
      rest.types && typeof rest.types === "object" && !Array.isArray(rest.types)
        ? Object.fromEntries(Object.entries(rest.types).map(([type, info]) => [type, soundless(info)]))
        : rest.types;
    return JSON.stringify(rest.types === undefined ? rest : { ...rest, types });
  } catch {
    return text;
  }
}

export function hashTexts(files) {
  const f = new Fnv64();
  for (const [name, text] of files) {
    if (!counts(name, text)) continue;
    f.feed(name);
    f.feed(text === null ? "\u0000missing" : played(name, text));
  }
  return f.hex();
}

async function readFileText({ root, active, target }, name) {
  if (root && active && typeof active.gen === "string") {
    try {
      const file = await readOpfsFile(root, `${genPath(active.gen)}/${name}`);
      if (file && typeof file.text === "function") return await file.text();
    } catch {
      // Fall through to the network /d2 copy.
    }
  }
  if (typeof target?.fetch === "function") {
    try {
      const res = await target.fetch(`/d2/${name}`);
      if (!res) return null;
      if (res.ok === false || (typeof res.status === "number" && res.status >= 400)) return null;
      return typeof res.text === "function" ? await res.text() : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Compute the 16-hex-digit simulation data hash from the client's D2 files.
 * Returns null when none of the 11 base DATA_FILES can be read.
 */
export async function computeClientDataHash({ root = null, active = null, target = globalThis } = {}) {
  const files = [];
  let readableDataFiles = 0;
  for (const name of HASHED_FILES) {
    const text = await readFileText({ root, active, target }, name);
    if (text !== null && name !== "warlock.json") readableDataFiles += 1;
    files.push([name, text]);
  }
  if (readableDataFiles === 0) return null;
  return hashTexts(files);
}
