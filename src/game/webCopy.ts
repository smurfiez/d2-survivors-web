// The website's backup copies of the save (HOR-2928). The save is localStorage only, and a browser can come back with it
// gone and nothing else: a Chrome player's every hero went after a crash and a restart, with storage left working and
// empty. So the save is also copied into IndexedDB, a separate store a damaged localStorage doesn't take with it: the
// newest RECENT copies, and the last copy of each of the newest DAYS days, only of a save with progress (so a fresh
// start never replaces one that had some). As the game opens with no save at all in localStorage, meta.ts
// restoreWebCopy writes the newest copy back before anything reads the save, and the main menu says "Your save is
// back". The desktop app keeps its own copy outside Chromium instead (desktop/saveCopy.ts, HOR-2418): none here there.
// Clearing the site's data clears both, as a player who wants it gone means it to.
import { diagnostics } from './diagnostics.ts';
import { saveKeys } from './saveMode.ts';

/** One copy of the save: its JSON, and when it was written (ms since 1970, its key). */
export interface SaveCopy {
  at: number;
  text: string;
}

/** Where copies are kept: IndexedDB on the website, memory in the tests. */
export interface CopyStore {
  all(): Promise<SaveCopy[]>;
  put(copy: SaveCopy): Promise<void>;
  drop(at: number): Promise<void>;
}

/** The newest copies kept, whatever their days. */
export const RECENT = 3;
/** The days whose last copy is kept, the newest first. */
export const DAYS = 3;
/** A copy at most this often (ms), but at once for an urgent write (an act's start, Save and Exit, a run's end). */
export const COPY_EVERY_MS = 60_000;
/** How long the game waits for IndexedDB as it opens before it starts without the copy (ms). */
const RESTORE_WAIT_MS = 3000;
/**
 * The preview at /next/ keeps its own copies, as it keeps its own localStorage (previewStorage.ts), and Hardcore its own
 * beside Softcore's (saveMode.ts, HOR-3532): read as the store first opens, once the page's mode is settled.
 */
const dbName = () => `${import.meta.env.VITE_PREVIEW ? 'd2s-next:' : ''}${saveKeys().copies}`;
const STORE = 'copies';

/**
 * Whether a record from the store is a copy at all: one browser's store came back with a null among them, and reading
 * its `at` threw, so no copy was written or restored after it (HOR-5633). One that isn't is passed over, left as it is.
 */
const isCopy = (record: unknown): record is SaveCopy =>
  typeof record === 'object' && record !== null && typeof (record as SaveCopy).at === 'number' && typeof (record as SaveCopy).text === 'string';

/** Which of `copies` stay, the newest first: the newest RECENT, and the last of each of the newest DAYS days (local). */
export function keptCopies(copies: readonly SaveCopy[]): SaveCopy[] {
  const newest = [...copies].sort((a, b) => b.at - a.at);
  const kept = new Set(newest.slice(0, RECENT));
  const days = new Set<string>();
  for (const copy of newest) {
    const day = new Date(copy.at).toDateString();
    if (days.has(day)) continue;
    if (days.size === DAYS) break;
    days.add(day);
    kept.add(copy);
  }
  return newest.filter((copy) => kept.has(copy));
}

/** A request's result, as a promise. */
function done<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** IndexedDB's store of copies, opened once: null in the desktop app, or a browser without IndexedDB. */
function indexedStore(): CopyStore | null {
  const idb = globalThis.indexedDB;
  if (!idb || globalThis.location?.protocol === 'app:') return null;
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = idb.open(dbName(), 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'at' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked'));
    }));
  const store = async (mode: IDBTransactionMode) => (await db()).transaction(STORE, mode).objectStore(STORE);
  return {
    all: async () => done((await store('readonly')).getAll() as IDBRequest<SaveCopy[]>),
    put: async (copy) => void (await done((await store('readwrite')).put(copy))),
    drop: async (at) => void (await done((await store('readwrite')).delete(at))),
  };
}

let store: CopyStore | null | undefined;
const copyStore = () => (store === undefined ? (store = indexedStore()) : store);

/** Copies go to `replacement` from now on (the tests' memory); null for none, undefined for IndexedDB again. */
export function useCopyStore(replacement: CopyStore | null | undefined) {
  store = replacement;
  lastCopy = -Infinity;
  waiting = null;
  clearTimeout(timer);
}

let lastCopy = -Infinity;
let waiting: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let failed = false;

/** The copy being written, if any: the next waits for it, so none drops a copy written meanwhile. */
let writing: Promise<void> = Promise.resolve();

/** Writes `text` as the newest copy, then drops what keptCopies doesn't keep. */
function copyNow(text: string, at: number) {
  writing = writing.then(() => copyOne(text, at));
}

async function copyOne(text: string, at: number) {
  const copies = copyStore();
  if (!copies) return;
  try {
    await copies.put({ at, text });
    const all = (await copies.all()).filter(isCopy);
    const kept = new Set(keptCopies(all));
    for (const copy of all) if (!kept.has(copy)) await copies.drop(copy.at);
  } catch (error) {
    // IndexedDB off or full: the save itself is written all the same. Said once a page.
    if (!failed) diagnostics.note('warn', `save: the browser's backup copy could not be written (${String(error)})`);
    failed = true;
  }
}

/**
 * A copy of the save just written (`text`), if it holds `progress`: within COPY_EVERY_MS of the last only if `urgent`,
 * else the newest such save once that's past.
 */
export function keepCopy(text: string, progress: boolean, urgent = false, now = Date.now()) {
  if (!progress || !copyStore()) return;
  if (urgent || now - lastCopy >= COPY_EVERY_MS) {
    clearTimeout(timer);
    waiting = null;
    lastCopy = now;
    copyNow(text, now);
    return;
  }
  if (waiting === null) {
    timer = setTimeout(() => {
      const text = waiting;
      waiting = null;
      if (text !== null) keepCopy(text, true, true);
    }, lastCopy + COPY_EVERY_MS - now);
  }
  waiting = text;
}

/** The newest copy's JSON, or null: with none, no IndexedDB, or none in RESTORE_WAIT_MS. */
export async function newestCopy(): Promise<string | null> {
  const copies = copyStore();
  if (!copies) return null;
  let wait: ReturnType<typeof setTimeout> | undefined;
  try {
    const all = await Promise.race([copies.all(), new Promise<null>((resolve) => (wait = setTimeout(() => resolve(null), RESTORE_WAIT_MS)))]);
    return all ? (keptCopies(all.filter(isCopy))[0]?.text ?? null) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(wait);
  }
}
