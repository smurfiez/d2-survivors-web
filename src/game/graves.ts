// Hardcore's graves beside the save (HOR-3539, docs/design/2026-10-26-hardcore.md "2. Graves, beside the save"), so a
// save copied back over a newer one can't raise the dead. Outside the save, the game keeps each Hardcore hero's grave
// (her record as she died, by her permanent hero id: climb.ts) and the save's generation (Save.gen, a count each
// Hardcore write raises: meta.ts writeSave), in three stores:
//
//  - localStorage's own key, GRAVES_KEY, beside the save (under `d2s-next:` at /next/, as the save is);
//  - IndexedDB, a database of its own (`d2-survivors/hc/graves`), read as the page opens (openGraves, from main.ts);
//  - in the desktop app, a file the main process writes outside Chromium's storage (desktop/graves.ts, through
//    preload.ts's d2app.graves and keepGraves).
//
// The order of writes:
//  - a death: her grave first, into every store at once (layGrave, hardcoreDeath.ts's grave seam), then the save, so a
//    crash between the two still kills her;
//  - every write: the save first, then the generation (savedGen), so a save that failed to write is never read as an
//    old one. localStorage's key takes it at once: it's written in the same store right after the save, so it can't
//    be on disk while the save isn't. IndexedDB and the desktop file take a generation only once it's SETTLE_MS old
//    (settle): their writes can reach disk before the browser's localStorage does (Chromium writes it a minute or more
//    behind, desktop/persist.ts), and a crash then must never leave them ahead of a legit save.
//
// As Hardcore's save loads (meta.ts loadSave), a living hero whose id has a grave in any store is dead (meta.ts
// buryGraved), and a save whose generation is below the highest any store holds was copied back: it plays, but its
// living heroes never rank again (Hero.unranked 'restored'). Never a refusal: nothing here stops a save from playing, and
// a store that's missing, slow, full or unreadable only knows less. A save the game itself played back from the
// website's backup copy (meta.ts restoreWebCopy) is lifted, never marked: that copy can lag the save.
import { attempt, diagnostics } from './diagnostics.ts';
import { readFallen, type FallenHero } from './fallen.ts';
import { hardcore, pageOpening } from './saveMode.ts';

/** localStorage's key for the graves and the generation. */
export const GRAVES_KEY = 'd2-survivors/hc/graves';
/** IndexedDB's database for them, and its one store and record. */
const DB = 'd2-survivors/hc/graves';
const STORE = 'graves';
const RECORD = 'graves';
/** The most graves the stores keep, the newest: past it the oldest go (the save's own fallen keep them all). */
export const MAX_GRAVES = 1000;
/**
 * How old a generation is (ms) before IndexedDB and the desktop file take it: past the longest a browser keeps a
 * localStorage write from disk. Chromium's rate limits put a big save a minute or more behind (desktop/persist.ts).
 */
export const SETTLE_MS = 10 * 60_000;
/** How long the page waits for IndexedDB as it opens (ms), before the save loads without it. */
export const OPEN_WAIT_MS = 1500;

/** A grave: a fallen hero's record (fallen.ts) with her hero id, without her gear. */
export type Grave = Omit<FallenHero, 'gear' | 'hero'> & { hero: string };

/** What a store holds: the save's generation, and the graves, the newest first. */
export interface Graves {
  gen: number;
  graves: Grave[];
}

/** A store that answers at once: localStorage's key, the desktop app's file. Whether a write took. */
export interface NearStore {
  read(): string | null;
  write(text: string): boolean;
}

/** A store that answers later: IndexedDB's. */
export interface FarStore {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A store's text, strictly: its generation (0 for one that makes no sense) and its graves that read whole. */
export function readGraves(text: string | null): Graves | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.v !== 1) return null;
  const gen = Number.isSafeInteger(raw.gen) && (raw.gen as number) >= 0 ? (raw.gen as number) : 0;
  const read = readFallen(Array.isArray(raw.graves) ? raw.graves.slice(0, MAX_GRAVES) : undefined) ?? [];
  return { gen, graves: read.flatMap(({ gear: _, hero, ...rest }) => (hero ? [{ ...rest, hero }] : [])) };
}

/** A store's text for `gen` and `graves`. */
const graveText = (gen: number, graves: readonly Grave[]) => JSON.stringify({ v: 1, gen, graves });

// ——— The stores ———

const localStore: NearStore = {
  read: () => {
    try {
      return localStorage.getItem(GRAVES_KEY);
    } catch {
      return null;
    }
  },
  write: (text) => {
    try {
      localStorage.setItem(GRAVES_KEY, text);
      return true;
    } catch {
      return false;
    }
  },
};

/** The desktop app's file, through its preload (desktop/graves.ts): null on the website, or an app without it. */
function desktopStore(): NearStore | null {
  const app = (globalThis as { d2app?: { graves?(): string | null; keepGraves?(text: string): boolean } }).d2app;
  const read = app?.graves;
  const write = app?.keepGraves;
  if (typeof read !== 'function' || typeof write !== 'function') return null;
  return {
    read: () => {
      try {
        const text = read();
        return typeof text === 'string' ? text : null;
      } catch {
        return null;
      }
    },
    write: (text) => {
      try {
        return write(text) === true;
      } catch {
        return false;
      }
    },
  };
}

/** A request's result, as a promise. */
function done<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** IndexedDB's, opened once: null without IndexedDB. The preview keeps its own, as its localStorage. */
function indexedStore(): FarStore | null {
  // A browser that won't give a page IndexedDB can throw as it's asked for (a SecurityError): none, then.
  let idb: IDBFactory | undefined;
  try {
    idb = globalThis.indexedDB;
  } catch {
    return null;
  }
  if (!idb) return null;
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = idb.open(`${import.meta.env.VITE_PREVIEW ? 'd2s-next:' : ''}${DB}`, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked'));
    }));
  const store = async (mode: IDBTransactionMode) => (await db()).transaction(STORE, mode).objectStore(STORE);
  return {
    read: async () => {
      const value: unknown = await done((await store('readonly')).get(RECORD));
      return typeof value === 'string' ? value : null;
    },
    write: async (text) => void (await done((await store('readwrite')).put(text, RECORD))),
  };
}

// ——— What this page knows ———

interface Stores {
  local: NearStore;
  desktop: NearStore | null;
  far: FarStore | null;
  now: () => number;
}

/** The stores in use: the real ones unless a test set its own (useGraveStores). */
let overrides: Partial<Stores> = {};
let stores: Stores | null = null;
const storesNow = (): Stores =>
  (stores ??= {
    local: overrides.local ?? localStore,
    desktop: overrides.desktop !== undefined ? overrides.desktop : desktopStore(),
    far: overrides.far !== undefined ? overrides.far : indexedStore(),
    now: overrides.now ?? (() => globalThis.performance?.now() ?? Date.now()),
  });

/** Every grave known, the newest first. */
let graves: Grave[] = [];
/** The highest generation any store has shown this page. */
let seen = 0;
/** The highest generation this page has written, read from localStorage's key, or lifted a loaded save to. */
let pageGen = 0;
/** The highest generation IndexedDB and the desktop file have been given (or showed). */
let settled = 0;
/** The hero ids each store held as last read or written: one missing a grave is written again. */
const held: Record<'local' | 'desktop' | 'far', Set<string> | null> = { local: null, desktop: null, far: null };
/** The generations written and when, waiting for SETTLE_MS before the far stores take them. */
let pending: { gen: number; t: number }[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
/** Whether the save was played back from the website's backup copy as the page opened (meta.ts restoreWebCopy). */
let fromCopy = false;

/** The graves in `found` added to what's known, each hero once, the newest first, at most MAX_GRAVES. */
function addGraves(found: readonly Grave[]) {
  const ids = new Set(graves.map((g) => g.hero));
  const added = found.filter((g) => !ids.has(g.hero) && (ids.add(g.hero), true));
  if (added.length) graves = [...graves, ...added].sort((a, b) => b.at - a.at).slice(0, MAX_GRAVES);
}

/** A store's record, read: its graves known, its generation seen. */
function take(which: keyof typeof held, record: Graves | null) {
  held[which] = new Set(record?.graves.map((g) => g.hero) ?? []);
  if (!record) return;
  addGraves(record.graves);
  seen = Math.max(seen, record.gen);
  if (which === 'local') pageGen = Math.max(pageGen, record.gen);
  else settled = Math.max(settled, record.gen);
}

/** Which opening of the page this knowledge is of (saveMode.ts pageOpening): the tests open it again and again. */
let opening = -1;

/** The stores that answer at once, read once a page. */
function start() {
  if (opening !== pageOpening()) {
    forget();
    opening = pageOpening();
  }
  if (started) return;
  started = true;
  const { local, desktop } = storesNow();
  take('local', readGraves(attempt('hardcore: the graves beside the save', () => local.read()) ?? null));
  if (desktop) take('desktop', readGraves(attempt("hardcore: the desktop app's graves", () => desktop.read()) ?? null));
}

function writeLocal() {
  if (storesNow().local.write(graveText(pageGen, graves))) held.local = new Set(graves.map((g) => g.hero));
}

/** IndexedDB's writes, one after another. */
let farWrites: Promise<void> = Promise.resolve();

/**
 * The desktop file at once, IndexedDB as soon as it answers: the graves known, the settled generation. IndexedDB is
 * read first where it hasn't been yet, so a write never lowers what it holds nor drops a grave of its own.
 */
function writeFar() {
  const { desktop, far } = storesNow();
  if (desktop?.write(graveText(settled, graves))) held.desktop = new Set(graves.map((g) => g.hero));
  if (!far) return;
  farWrites = farWrites
    .then(async () => {
      if (!held.far) take('far', readGraves(await far.read()));
      const ids = new Set(graves.map((g) => g.hero));
      await far.write(graveText(settled, graves));
      held.far = ids;
    })
    .catch((error: unknown) => diagnostics.note('warn', `hardcore: the graves in IndexedDB could not be written (${String(error)})`));
}

/** Every store missing a grave known, written again: IndexedDB only once it has been read. */
function spread() {
  const missing = (ids: Set<string> | null) => !!ids && graves.some((g) => !ids.has(g.hero));
  if (!held.local || missing(held.local)) writeLocal();
  if (missing(held.desktop) || missing(held.far)) writeFar();
}

/** For tests: once IndexedDB's writes so far are done. */
export const farWritten = () => farWrites;

/**
 * As a Hardcore page opens, before its save loads (main.ts): the stores that answer at once read, and IndexedDB's
 * waited for up to `wait` ms. One that answers later is still taken in: its generation counts from the next load.
 * Each store missing a grave another holds gets it. Nothing in Softcore.
 */
export async function openGraves(wait = OPEN_WAIT_MS): Promise<void> {
  if (!hardcore()) return;
  // Never in the boot's way (main.ts awaits it): a store that throws only knows less.
  const opened = attempt('hardcore: the graves beside the save', () => {
    start();
    spread();
    return storesNow().far;
  });
  const far = opened ?? null;
  if (!far) return;
  const reading = Promise.resolve()
    .then(() => far.read())
    .then((text) => {
      take('far', readGraves(text));
      spread();
    })
    .catch((error: unknown) => diagnostics.note('warn', `hardcore: the graves in IndexedDB could not be read (${String(error)})`));
  let waited: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([reading, new Promise<void>((resolve) => (waited = setTimeout(resolve, wait)))]);
  clearTimeout(waited);
}

/**
 * What's known as a Hardcore save loads: each grave by her hero id, and the highest generation any store holds or this
 * page has written (a save below one this page wrote was put back under it).
 */
export function gravesHeld(): { graves: ReadonlyMap<string, Grave>; gen: number } {
  start();
  return { graves: new Map(graves.map((g) => [g.hero, g])), gen: Math.max(seen, pageGen) };
}

/** Whether the save loading was played back from the website's backup copy (meta.ts restoreWebCopy). */
export function playedBack() {
  start();
  return fromCopy;
}

/** The website's backup copy was played back into localStorage as the page opened (meta.ts restoreWebCopy). */
export function notePlayedBack() {
  start();
  fromCopy = true;
}

/** The generation of the next Hardcore write of `save`: past its own and past every one this page has written. */
export function nextGen(gen: number | undefined): number {
  start();
  return Math.max(gen ?? 0, pageGen) + 1;
}

/**
 * A Hardcore save loaded at generation `gen` (lifted already where a store held more): the page writes on from it,
 * and the far stores take it once it's settled.
 */
export function loadedGen(gen: number) {
  start();
  pageGen = Math.max(pageGen, gen);
  queue(gen);
}

/**
 * A Hardcore save written at generation `gen` (meta.ts writeSave, once localStorage took it): localStorage's key at
 * once, IndexedDB and the desktop file once it's SETTLE_MS old.
 */
export function savedGen(gen: number) {
  start();
  pageGen = Math.max(pageGen, gen);
  writeLocal();
  queue(gen);
}

function queue(gen: number) {
  if (gen <= settled || pending.some((p) => p.gen >= gen)) return;
  pending.push({ gen, t: storesNow().now() });
  schedule();
}

function schedule() {
  if (timer !== undefined || pending.length === 0) return;
  const wait = Math.max(0, pending[0].t + SETTLE_MS - storesNow().now());
  timer = setTimeout(() => {
    timer = undefined;
    settle();
  }, wait);
  // Node's timer (the tests, the harness) doesn't keep the process alive for it.
  (timer as { unref?: () => void }).unref?.();
}

/** The generations SETTLE_MS old go to IndexedDB and the desktop file: the newest of them. */
export function settle() {
  const now = storesNow().now();
  let gen = settled;
  while (pending.length && pending[0].t + SETTLE_MS <= now) gen = Math.max(gen, pending.shift()!.gen);
  if (gen > settled) {
    settled = gen;
    writeFar();
  }
  schedule();
}

/**
 * A Hardcore hero's grave (hardcoreDeath.ts's grave seam, before the save is written): into every store at once, so a
 * crash before the save still kills her. A hero with no id (none was ever written) has no grave to lay.
 */
export function layGrave(fallen: FallenHero) {
  if (!hardcore()) return;
  start();
  const { gear: _, hero, ...rest } = fallen;
  if (!hero) {
    diagnostics.note('warn', `hardcore: the ${fallen.cls} fell with no hero id, so no grave`);
    return;
  }
  addGraves([{ ...rest, hero }]);
  writeLocal();
  writeFar();
}

/**
 * For tests: the stores to use (a store left out is the real one, null none), and the page as it opened, knowing
 * nothing yet.
 */
export function useGraveStores(set: Partial<Stores> = {}) {
  overrides = set;
  resetGraves();
}

/** For tests: the page as it opened, knowing nothing yet (as a reload leaves it), its stores as they were set. */
export function resetGraves() {
  forget();
  opening = pageOpening();
}

/** Everything this page knew, gone, as a reload leaves it. */
function forget() {
  clearTimeout(timer);
  timer = undefined;
  stores = null;
  graves = [];
  seen = 0;
  pageGen = 0;
  settled = 0;
  held.local = held.desktop = held.far = null;
  pending = [];
  farWrites = Promise.resolve();
  started = false;
  fromCopy = false;
}
