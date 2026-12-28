// Picking the player's Diablo II folder (HOR-491): the File System Access API's folder picker where the browser has
// it (Chrome, Edge), whose handle is kept so a later build can read the folder again for the parts it extracts
// differently; elsewhere (Firefox, Safari) an <input type="file" webkitdirectory>. Either way only the files the
// extraction reads are kept: the top level's MPQs, or D2R's storage (tools/install.ts installReads()).
import { INSTALL_SEARCH_DEPTH, installRoot, LOOK_INTO, underRoot } from '../../../tools/casc/locate.ts';
import { filesFromDirectoryHandle, pickedFiles, type DirectoryHandleLike, type FileHandleLike } from '../../../tools/casc/source.ts';
import { detectInstall, installReads, type InstallCheck } from '../../../tools/install-check.ts';
import type { Picked } from './importer.ts';
import type { KeptAccess } from './refresh.ts';

export interface PickedFolder {
  /** The folder's own name. */
  name: string;
  files: Picked[];
  check: InstallCheck;
  /** The size of the files the extraction reads. */
  bytes: number;
}

type DirectoryHandle = DirectoryHandleLike & {
  queryPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>;
};
type Picker = (options: { id?: string; mode?: 'read' }) => Promise<DirectoryHandle>;
const directoryPicker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/**
 * Whether the folder picker keeps a handle (the File System Access API). `?picker=input` on the page uses the
 * <input> anyway, as Firefox and Safari do (and as a headless browser can be handed files).
 */
export function keepsHandle() {
  return !!directoryPicker() && new URLSearchParams(location.search).get('picker') !== 'input';
}

/** Where a folder picked through the <input> goes: it comes in its own time (or never, closed), not as an answer. */
let picked: (folder: PickedFolder) => void = () => {};

/** Hears of each folder picked through the <input> (pickFolder() answers null there). */
export function onPicked(listener: (folder: PickedFolder) => void) {
  picked = listener;
}

/**
 * Asks for the folder. With the File System Access API, the folder, or null when the picker was closed; through the
 * <input>, null at once, and the folder goes to onPicked() once chosen. Call it straight from a click: browsers
 * require one.
 */
export async function pickFolder(): Promise<PickedFolder | null> {
  const picker = directoryPicker();
  if (keepsHandle() && picker) {
    let handle: DirectoryHandle;
    try {
      handle = await picker({ id: 'diablo-ii', mode: 'read' });
    } catch (error) {
      if ((error as Error).name === 'AbortError') return null;
      throw error;
    }
    await keepHandle(handle);
    const install = (await installHandle(handle)) ?? handle;
    return folderOf(install.name, await filesOf(install));
  }
  folderInput().click();
  return null;
}

/** The folder a handle kept from an earlier pick holds, if the browser still lets this page read it; else null. */
export async function keptFolder(ask: boolean): Promise<PickedFolder | null> {
  const handle = await keptHandle();
  if (!handle) return null;
  let permission = (await handle.queryPermission?.({ mode: 'read' })) ?? 'granted';
  if (permission !== 'granted' && ask) permission = (await handle.requestPermission?.({ mode: 'read' })) ?? 'denied';
  if (permission !== 'granted') return null;
  try {
    const install = (await installHandle(handle)) ?? handle;
    return folderOf(install.name, await filesOf(install));
  } catch {
    return null; // moved or deleted since
  }
}

export async function hasKeptFolder() {
  return !!(await keptHandle());
}

/**
 * Whether a folder handle is kept, and if so whether the browser lets this page read it now ('granted'), asks first
 * ('prompt', which needs a click: keptFolder(true)) or won't ('denied'). A browser without the File System Access API
 * (Firefox, Safari) keeps none (HOR-867).
 */
export async function keptAccess(): Promise<KeptAccess> {
  if (!keepsHandle()) return 'none';
  const handle = await keptHandle();
  if (!handle) return 'none';
  try {
    return (await handle.queryPermission?.({ mode: 'read' })) ?? 'granted';
  } catch {
    return 'denied';
  }
}

function folderOf(name: string, files: Picked[]): PickedFolder {
  const wanted = files.filter(([path]) => installReads(path));
  return { name, files: wanted, check: detectInstall(wanted.map(([path]) => path)), bytes: wanted.reduce((sum, [, file]) => sum + file.size, 0) };
}

/**
 * Whether a folder holds an install at its top, from its entries alone: the MPQs, D2R's .build.info, or a Data folder
 * (Steam's D2R has no .build.info, only its static storage in Data, HOR-916; the storage is checked once it's read).
 */
async function holdsInstall(handle: DirectoryHandleLike) {
  for await (const entry of handle.values()) {
    const name = entry.name.toLowerCase();
    if (entry.kind === 'file' && (name === 'd2data.mpq' || name === '.build.info')) return true;
    if (entry.kind === 'directory' && name === 'data') return true;
  }
  return false;
}

/**
 * The install in the picked folder or below it (HOR-865): the folder itself, else the first found down Steam's and
 * Blizzard's folders (locate.ts LOOK_INTO), at most INSTALL_SEARCH_DEPTH down; null for none. A player with D2R from
 * Steam picks the library, or steamapps/common, as often as the game's own folder.
 */
async function installHandle(handle: DirectoryHandleLike, depth = INSTALL_SEARCH_DEPTH): Promise<DirectoryHandleLike | null> {
  if (await holdsInstall(handle)) return handle;
  if (depth <= 0) return null;
  const below: DirectoryHandleLike[] = [];
  for await (const entry of handle.values()) if (entry.kind === 'directory' && LOOK_INTO.test(entry.name)) below.push(entry);
  for (const dir of below.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const found = await installHandle(dir, depth - 1);
    if (found) return found;
  }
  return null;
}

/** The top level's files, and D2R's storage under Data/ when it's a D2R folder: Battle.net's or Steam's. */
async function filesOf(handle: DirectoryHandleLike): Promise<Picked[]> {
  const top: Picked[] = [];
  let data = false;
  for await (const entry of handle.values()) {
    if (entry.kind === 'file' && installReads(entry.name)) top.push([entry.name, await (entry as FileHandleLike).getFile()]);
    if (entry.kind === 'directory' && entry.name.toLowerCase() === 'data') data = true;
  }
  if (!data || top.some(([path]) => path.toLowerCase() === 'd2data.mpq')) return top;
  return [...top.filter(([path]) => path.toLowerCase() !== '.build.info'), ...(await filesFromDirectoryHandle(handle))];
}

/** The folder <input>, made once and kept: what's chosen through it, whenever, goes to onPicked(). */
let input: HTMLInputElement | null = null;
function folderInput() {
  if (input) return input;
  const made = document.createElement('input');
  made.type = 'file';
  made.webkitdirectory = true;
  made.multiple = true;
  made.hidden = true;
  made.id = 'own-files-input';
  document.body.append(made);
  made.addEventListener('change', () => {
    const files = [...(made.files ?? [])];
    made.value = '';
    if (!files.length) return;
    const first = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
    const all = pickedFiles(files);
    // The install may be below the folder picked (HOR-865): Steam's library, or steamapps/common.
    const root = installRoot(all.map(([path]) => path)) ?? '';
    const name = root ? root.split('/').pop()! : first.includes('/') ? first.split('/')[0] : '';
    picked(folderOf(name, underRoot(all, root)));
  });
  return (input = made);
}

/** Makes the folder <input> ready before it's needed (a test hands it files straight away). */
export function prepareInput() {
  if (!keepsHandle()) folderInput();
}

// The kept handle, in IndexedDB (a handle can't go in localStorage).
const DB = 'd2s-own-files';
const STORE = 'handles';

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

/**
 * The kept handle as last read or kept, so a click's requestPermission() comes at once, while the browser still
 * counts the click (undefined: not read yet).
 */
let kept: DirectoryHandle | null | undefined;

async function keepHandle(handle: DirectoryHandle) {
  kept = handle;
  try {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const put = db.transaction(STORE, 'readwrite').objectStore(STORE).put(handle, 'install');
      put.onsuccess = () => resolve();
      put.onerror = () => reject(put.error);
    });
    db.close();
  } catch {
    // Not kept: a later build asks for the folder again.
  }
}

async function keptHandle(): Promise<DirectoryHandle | null> {
  if (kept !== undefined) return kept;
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await database();
    const handle = await new Promise<DirectoryHandle | null>((resolve) => {
      const get = db.transaction(STORE).objectStore(STORE).get('install');
      get.onsuccess = () => resolve((get.result as DirectoryHandle | undefined) ?? null);
      get.onerror = () => resolve(null);
    });
    db.close();
    return (kept = handle);
  } catch {
    return null;
  }
}
