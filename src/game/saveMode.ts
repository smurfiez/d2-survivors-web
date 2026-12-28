// Which save is in play (HOR-3532, docs/design/2026-10-26-hardcore.md "Two saves"): Softcore's, as there has always
// been, or Hardcore's, a second save beside it that nothing crosses. Every key a save's code reads or writes comes from
// here (saveKeys), by the page's one mode: fixed once as the page opens (modeSwitch.ts settleMode, from main.ts after
// the play lock) and never changed while it lives. A switch writes the save, sets the stored mode and reloads, so no
// module ever holds both saves, and no write of one page can reach the other mode's save, whatever the order of
// switches, reloads and closed tabs. Nothing here touches the DOM, so it can be read by any module and the tests.

/** The two saves (D2's Softcore and Hardcore characters). */
export type SaveMode = 'softcore' | 'hardcore';

/** The stored mode, the next page's: a switch sets it and reloads. Unset: Softcore. */
export const MODE_KEY = 'd2-survivors/mode/v1';

/** The keys of one mode's save. The preview at /next/ keeps each under its own prefix (previewStorage.ts). */
export interface SaveKeys {
  /** The save itself (meta.ts loadSave, writeSave). */
  save: string;
  /** What's kept aside beside it, under this prefix (saveTrouble.ts setAside). */
  aside: string;
  /** The save START OVER replaced (meta.ts startOver). */
  beforeFreshStart: string;
  /** The save an import replaced (meta.ts importSave): Softcore's alone, as no code is made of Hardcore's. */
  beforeImport: string;
  /** The last hero picked (classSelect.ts). */
  classPick: string;
  /** The IndexedDB database of the website's backup copies (webCopy.ts). */
  copies: string;
}

const KEYS: Record<SaveMode, SaveKeys> = {
  softcore: {
    save: 'd2-survivors/save/v1',
    aside: 'd2-survivors/save/v1/',
    beforeFreshStart: 'd2-survivors/save/before-fresh-start',
    beforeImport: 'd2-survivors/save/before-import',
    classPick: 'd2-survivors/class/v1',
    copies: 'd2-survivors/save-copies',
  },
  hardcore: {
    save: 'd2-survivors/hc/v1',
    aside: 'd2-survivors/hc/v1/',
    beforeFreshStart: 'd2-survivors/hc/before-fresh-start',
    beforeImport: 'd2-survivors/hc/before-import',
    classPick: 'd2-survivors/hc/class/v1',
    copies: 'd2-survivors/hc/save-copies',
  },
};

/**
 * Where the online saves kept on the device for COPY TO OFFLINE live (online/keptCopy.ts, HOR-8637): one key a mode
 * under it, outside every save's keys above, so nothing reads one as a save. Here, beside them, as the preview's storage
 * (previewStorage.ts) leaves them out of its copy and imports nothing that holds the save's room.
 */
export const KEPT_PREFIX = 'd2s:online-kept/';

/** The page's mode, once fixed: null till then. */
let fixed: SaveMode | null = null;
/** Whether this page plays online (HOR-7088, online/page.ts): fixed with its mode, never changed while it lives. */
let online = false;

/**
 * `mode`'s keys: the page's own by default. An online page's are kept apart (`d2-survivors/online/...`): its save is the
 * server's, held in memory (meta.ts useSaveStore), so no write of an online page, whatever writes, reaches the device's
 * offline saves. `offline` asks for the device's own whatever the page (the wings and glow read for a claim).
 */
export function saveKeys(mode: SaveMode = saveMode(), offline = !online): SaveKeys {
  if (offline) return KEYS[mode];
  const keys = KEYS[mode];
  return Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, key.replace(/^d2-survivors\//, 'd2-survivors/online/')])) as unknown as SaveKeys;
}

/** This page plays online in `mode`: its mode fixed, and its keys apart from the device's saves. False where it can't. */
export function fixOnline(mode: SaveMode): boolean {
  if (!fixMode(mode)) return false;
  online = true;
  return true;
}

/** Whether this page plays online. */
export const onlinePage = () => online;

/** The other mode: Softcore's for Hardcore, Hardcore's for Softcore. */
export const otherMode = (mode: SaveMode): SaveMode => (mode === 'hardcore' ? 'softcore' : 'hardcore');

/**
 * The page's mode. Fixed by its first read: a page that reads it before modeSwitch.ts settles it (a module, a test) is
 * Softcore's for good, so nothing ever reads one save and writes the other.
 */
export function saveMode(): SaveMode {
  return (fixed ??= 'softcore');
}

export const hardcore = () => saveMode() === 'hardcore';

/** Fixes the page's mode as `mode`: false where it was fixed already as the other. */
export function fixMode(mode: SaveMode): boolean {
  if (fixed !== null && fixed !== mode) return false;
  fixed = mode;
  return true;
}

/** The stored mode, the one this page opens in: Softcore unless it says Hardcore, and where storage can't be read. */
export function storedMode(): SaveMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'hardcore' ? 'hardcore' : 'softcore';
  } catch {
    return 'softcore';
  }
}

/** Sets the stored mode for the next page (this page's stays as it was fixed). False where storage refused it. */
export function storeMode(mode: SaveMode): boolean {
  try {
    localStorage.setItem(MODE_KEY, mode);
    return localStorage.getItem(MODE_KEY) === mode;
  } catch {
    return false;
  }
}

/** How many times the page has opened: once, but in the tests, which open it again (resetSaveMode). */
let opened = 0;

/** Which opening of the page this is: what a module keeps of its save knows to start again (graves.ts, HOR-3539). */
export const pageOpening = () => opened;

/** For tests: the page as it opened, its mode not yet fixed (as a reload leaves it). */
export function resetSaveMode() {
  fixed = null;
  online = false;
  opened++;
}
