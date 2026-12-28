// A finished extraction moved into place (HOR-3175), apart from Electron for tests: the staging folder renamed over
// the data folder, the old one renamed aside first. On Windows a rename of a folder fails (EPERM, EACCES, EBUSY) while
// any program holds a file inside it open: an antivirus scanning the thousands of files just written, the search
// indexer, the extractor's process not quite gone. Those pass in moments, so each rename is tried again for a while,
// and a failure puts the old folder back and throws, for the setup screen to say what went wrong. It was a
// renameSync in an event handler: its throw ended the whole app with no word (desktop/mainErrors.ts).
import { existsSync, lstatSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { rename as renameAsync } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/** The codes Windows gives a rename of a folder something holds open, which pass once it lets go. */
export const PASSING_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY']);
/** How long a rename is tried again for, in all, ms: an antivirus' scan of a fresh folder takes seconds. */
export const RETRY_FOR_MS = 20_000;

export interface SwapIo {
  rename: (from: string, to: string) => Promise<void>;
  exists: (path: string) => boolean;
  remove: (path: string) => void;
  wait: (ms: number) => Promise<void>;
}

/** The calls removeTree makes, apart from Node's for tests. */
export interface TreeIo {
  lstat: (path: string) => { isDirectory(): boolean; isSymbolicLink(): boolean };
  readdir: (path: string) => string[];
  unlink: (path: string) => void;
  rmdir: (path: string) => void;
}

const NODE_TREE: TreeIo = { lstat: lstatSync, readdir: (path) => readdirSync(path), unlink: unlinkSync, rmdir: rmdirSync };

/**
 * Removes `path` and everything in it, but never what a link in it leads to (HOR-8391): a symbolic link or a Windows
 * junction (which lstat reads as a link) goes as a link, its target as it was. Node's own recursive rm went through a
 * junction on Windows under Electron 44 and emptied the folder it led to (HOR-8447's review), and every update now
 * removes the old data folder a swap set aside. A path that isn't there is no error; any other failure is thrown.
 */
export function removeTree(path: string, io: TreeIo = NODE_TREE) {
  let entry: { isDirectory(): boolean; isSymbolicLink(): boolean };
  try {
    entry = io.lstat(path);
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return;
    throw error;
  }
  if (entry.isSymbolicLink()) {
    // A link to a folder: unlink takes a symbolic link anywhere and a junction on Windows; rmdir is the fallback for a
    // directory link unlink refuses, and removes only the link.
    try {
      io.unlink(path);
    } catch {
      io.rmdir(path);
    }
    return;
  }
  if (!entry.isDirectory()) return io.unlink(path);
  for (const name of io.readdir(path)) removeTree(join(path, name), io);
  io.rmdir(path);
}

const NODE_IO: SwapIo = {
  rename: renameAsync,
  exists: existsSync,
  remove: (path) => removeTree(path),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Removes `path` as removeTree does, the whole tree again after a pause while the system says something holds it or
 * writes into it, for up to `retryFor` ms (HOR-8574): a Windows player's setup stopped before any step on "ENOTEMPTY
 * ... rmdir 'd2-extracting\sprites\monsters'", a stopped extraction's leftovers that something wrote into after
 * removeTree listed them, and every Try again stopped the same way. Each pass lists the folders afresh. True once it's
 * gone; false where `stopped` says so after a pause (the setup's Cancel), the folder left as it is.
 */
export async function removeTreeRetrying(path: string, io: Pick<SwapIo, 'remove' | 'wait'> = NODE_IO, retryFor = RETRY_FOR_MS, stopped = () => false) {
  let waited = 0;
  for (let pause = 100; ; pause = Math.min(pause * 2, 2000)) {
    try {
      io.remove(path);
      return true;
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (typeof code !== 'string' || !PASSING_CODES.has(code) || waited >= retryFor) throw error;
    }
    await io.wait(pause);
    if (stopped()) return false;
    waited += pause;
  }
}

/**
 * Renames `from` to `to`, again after a pause while the system says something holds it, for up to `retryFor` ms. A
 * try after a refusal that finds `from` gone and `to` there has its answer: the refused rename went through (HOR-8526:
 * a player's swap stopped on "ENOENT ... rename 'd2-extracting' -> 'd2'" though nothing else moves that folder).
 */
export async function renameRetrying(from: string, to: string, io: SwapIo = NODE_IO, retryFor = RETRY_FOR_MS) {
  let waited = 0;
  let refused = false;
  for (let pause = 100; ; pause = Math.min(pause * 2, 2000)) {
    try {
      await io.rename(from, to);
      return;
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (refused && code === 'ENOENT' && !io.exists(from) && io.exists(to)) return;
      if (typeof code !== 'string' || !PASSING_CODES.has(code) || waited >= retryFor) throw error;
      refused = true;
    }
    await io.wait(pause);
    waited += pause;
  }
}

/**
 * Puts the extraction in `staging` in place of `data`: `data` (when there is one) goes aside (retireTo), `staging`
 * becomes `data`, and the old one is removed. When `staging` won't move, `data` comes back as it was and the rename's
 * error is thrown. What's left of the old one after a failed removal goes at the next launch (main.ts, isRetired);
 * where the old one couldn't come back either, the next launch first puts one of the two in place (recoverData).
 */
export async function swapIn(staging: string, data: string, retired: string, io: SwapIo = NODE_IO, retryFor = RETRY_FOR_MS) {
  const hadData = io.exists(data);
  const aside = hadData ? retireTo(retired, io) : retired;
  if (hadData) await renameRetrying(data, aside, io, retryFor);
  try {
    await renameRetrying(staging, data, io, retryFor);
  } catch (error) {
    if (hadData) await renameRetrying(aside, data, io, retryFor).catch(() => undefined);
    throw error;
  }
  try {
    io.remove(aside);
  } catch {
    // Still held: the next launch removes it.
  }
}

/**
 * Where the old data folder goes aside (HOR-3580): `retired`, once a leftover of an earlier swap there is removed, else
 * past it, `retired-2`, `retired-3`... On Windows a folder won't rename onto one that's there (EPERM), so a `d2-old`
 * something held through the last launch's removal failed every swap after it, every retry alike.
 */
export function retireTo(retired: string, io: SwapIo = NODE_IO) {
  if (io.exists(retired)) {
    try {
      io.remove(retired);
    } catch {
      // Still held: the next free name instead.
    }
  }
  let aside = retired;
  for (let n = 2; io.exists(aside); n++) aside = `${retired}-${n}`;
  return aside;
}

/** Whether `name` in the app's folder is an old data folder set aside by a swap (retireTo), for the launch to remove. */
export const isRetired = (name: string, retired: string) => name === retired || new RegExp(`^${retired}-\\d+$`).test(name);

/** The calls recoverData makes, apart from Node's for tests. */
export interface RecoverIo {
  exists: (path: string) => boolean;
  /** The names in a folder, none where it can't be read. */
  list: (dir: string) => string[];
  renameSync: (from: string, to: string) => void;
  /** Whether a folder holds a whole extraction: the stamp written once its extractor said done. */
  finished: (path: string) => boolean;
  /** When its stamp was written, ms. */
  at: (path: string) => number;
}

const quietly = <T>(read: () => T, otherwise: T) => {
  try {
    return read();
  } catch {
    return otherwise;
  }
};

/** Node's calls, a folder's being finished told by `stamp`, the file an extraction writes once it's done. */
export const nodeRecoverIo = (stamp: string): RecoverIo => ({
  exists: existsSync,
  list: (dir) => quietly(() => readdirSync(dir), []),
  renameSync,
  finished: (path) => existsSync(join(path, stamp)),
  at: (path) => quietly(() => statSync(join(path, stamp)).mtimeMs, 0),
});

/**
 * At launch, before the leftovers go (HOR-8526): with no `data`, a swap stopped half way (the old folder set aside, and
 * neither it nor the new one back in place: on the owner's PC, d2-extracting held past the retries and then the old d2
 * held once aside), and finish removed the new one, the launch the old, leaving no game files. It's finished here
 * instead: the finished extraction in `staging` goes in, else the newest old folder a swap set aside. `clean` says
 * whether the leftovers may go: not while one that could be the game files is held where it is (the next launch tries
 * again).
 */
export function recoverData({ staging, data, retired }: { staging: string; data: string; retired: string }, io: RecoverIo) {
  if (io.exists(data)) return { restored: null, clean: true };
  const dir = dirname(data);
  const old = io
    .list(dir)
    .filter((name) => isRetired(name, basename(retired)))
    .map((name) => join(dir, name))
    .sort((a, b) => io.at(b) - io.at(a));
  const candidates = [staging, ...old].filter((path) => io.exists(path) && io.finished(path));
  for (const path of candidates) {
    try {
      io.renameSync(path, data);
      return { restored: basename(path), clean: true };
    } catch {
      // Held: the next one.
    }
  }
  return { restored: null, clean: candidates.length === 0 };
}

/** A read the app:// server streams (main.ts serve): what release() closes. */
interface Read {
  destroy(): unknown;
  once(event: 'close', listener: () => void): unknown;
}

/**
 * The reads the app:// server has open in the data folder (HOR-3580). The setup page plays its title music from it
 * while its art is the data folder's (main.ts setupArt), streamed by range as the game's music is, so a whole
 * extraction ended with a file in it open, and on Windows the folder wouldn't rename for as long as the music played.
 * release() closes them and holds new ones off (the server answers 503) until reopen(), once the swap is done.
 */
export class OpenReads {
  private open = new Set<Read>();
  /** True between release() and reopen(): nothing in the folder may be opened. */
  held = false;

  track<T extends Read>(read: T): T {
    this.open.add(read);
    read.once('close', () => this.open.delete(read));
    return read;
  }

  release() {
    this.held = true;
    for (const read of this.open) read.destroy();
    this.open.clear();
  }

  reopen() {
    this.held = false;
  }
}
