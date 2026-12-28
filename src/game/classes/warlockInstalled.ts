// HOR-4429. Whether this extraction has the Warlock, and his rows for the classic manifests.
//
// D2R's Warlock is no 1.14 class: his art and his class items are only in a D2R install that has him. The extraction's
// Warlock part (tools/extract-warlock.ts) writes them under warlock/ and its own manifest, warlock.json, and never into
// a classic part's files, so a classic install's extraction (no warlock.json) is the seven classes' game as it was, to
// the byte. The game reads warlock.json once, before any module that lists the classes evaluates (a top-level await:
// ROSTER, the trees, the item rolls are built as their modules load), and lays its rows over the classic manifests as
// each loads (withWarlockRows). Pages read the extraction's file; so do the headless harness and the replays, which
// stand in a page (tools/harness/headless/env.ts) and serve their d2/. Any other Node process (the tests, the wiki's
// extraction) has no page: it has him only when D2S_WARLOCK=1, with no rows.
import { d2Url } from '../d2url.ts';

/** The manifests whose rows warlock.json adds to. */
export type WarlockManifest = 'classes' | 'ui' | 'missiles' | 'items' | 'itemstats' | 'frontend';

/** public/d2/warlock.json. */
export interface WarlockFiles {
  installed: true;
  /** Each manifest's rows of his: keys a classic one hasn't, entries after a classic list's (tools/warlock/rows.ts). */
  rows: Partial<Record<WarlockManifest, unknown>>;
}

/** Why warlock.json says he isn't installed (its `reason`, tools/extract-warlock.ts), if it says. */
let notInstalled: string | null = null;

async function read(): Promise<WarlockFiles | null> {
  // No page (the tests, the wiki's extraction: they stand in a location but no document).
  if (typeof document === 'undefined') {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    return env?.D2S_WARLOCK === '1' ? { installed: true, rows: {} } : null;
  }
  try {
    const answer = await fetch(d2Url('warlock.json'));
    if (!answer.ok) return null;
    const files = (await answer.json()) as (Omit<Partial<WarlockFiles>, 'installed'> & { installed?: unknown; reason?: unknown }) | null;
    if (files?.installed === false && typeof files.reason === 'string') notInstalled = files.reason.slice(0, 300);
    return files?.installed === true && files.rows && typeof files.rows === 'object' ? (files as WarlockFiles) : null;
  } catch {
    // No file (a classic install's extraction, a build without it) or no answer: the seven classes.
    return null;
  }
}

/** warlock.json as read, or null where he isn't installed. */
export const warlockFiles: WarlockFiles | null = await read();

/** Whether the Warlock is installed: his class, skills, items and art. */
export const warlockInstalled = warlockFiles !== null;

/**
 * COPY DIAGNOSTICS' and REPORT's `warlock` line (HOR-9488, Game.ts): whether he's in, or why the extraction says he
 * isn't (a Steam install's extraction left him out unseen); null where warlock.json says neither.
 */
export const warlockReport = (): string | null => (warlockInstalled ? 'installed' : notInstalled);

/** Whether the item checks are reading the pools without him (withoutWarlockPools). */
let poolsWithout = false;

/**
 * `run` with the Warlock's rolls set aside, as every build before 20261216.2 rolled (HOR-9473): his affixes (his three
 * Grand Charm skillers among them, items.ts WARLOCK_AFFIXES), his StaffMods (a dagger's, itemStats.ts staffSkills) and
 * his uniques' craft lines (craft.ts uniqueLines) out of the pools. For the legit checks alone (items.ts rollMatches,
 * craft.ts craftMatches): an item rolled on the pools without him is what its seed or recipe made. Where he isn't
 * installed the pools have none of him, and `run` reads them as they are.
 */
export function withoutWarlockPools<T>(run: () => T): T {
  const held = poolsWithout;
  poolsWithout = true;
  try {
    return run();
  } finally {
    poolsWithout = held;
  }
}

/** Whether the pools are being read without him right now (withoutWarlockPools). */
export const warlockPoolsAside = () => poolsWithout;

/**
 * These maps are enumerated by saves, item rolls and the wiki. Without him the Warlock's row is gone and the classic
 * key order stands; with him his row comes last, so the seven classes' rolls and orders stay as classic's.
 */
export function installedClasses<T extends { warlock: unknown }>(all: T): T {
  return withWarlock(all, warlockInstalled);
}

/** `all` with the Warlock's row last when `installed`, without it otherwise (installedClasses, tested on its own). */
export function withWarlock<T extends { warlock: unknown }>(all: T, installed: boolean): T {
  const { warlock, ...classic } = all;
  return (installed ? { ...classic, warlock } : classic) as T;
}

/** Manifest `name` as loaded, with his rows laid over it where he's installed (classic rows always win). */
export function withWarlockRows<T>(name: WarlockManifest, manifest: T): T {
  const rows = warlockFiles?.rows[name];
  return manifest && rows ? (layRows(manifest, rows) as T) : manifest;
}

/**
 * `extra` laid over `base`: an object's keys merged (a key in both merged again, a value in both kept as `base` has
 * it), a list's entries appended. tools/warlock/rows.ts rowsOver makes `extra` so that this gives back his manifest.
 */
export function layRows(base: unknown, extra: unknown): unknown {
  if (Array.isArray(base)) return Array.isArray(extra) ? [...base, ...extra] : base;
  if (!isObject(base) || !isObject(extra)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) out[key] = key in base ? layRows(base[key], value) : value;
  return out;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
