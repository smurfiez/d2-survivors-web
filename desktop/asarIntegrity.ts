// The desktop app's check of its own files (HOR-2866): electron-builder's afterPack hook (afterPack.ts) writes the
// packed app.asar's SHA-256 beside it as app.asar.sha256, before the app is signed; the packaged app hashes its
// app.asar as it starts and compares. A mod that rewrites app.asar (a loot filter's patcher) leaves them apart, and
// the app marks each run it sends `patched` (leaderboard.ts), which the leaderboard refuses (src/leaderboard/legit.ts).
// A mark, never proof alone: a patcher could write the file too. Pure but for the file reads, given as `fs`: the main
// process passes Electron's original-fs, which reads app.asar as the file it is, where node:fs reads it as a folder.
//
// Before the files, whether this is our app at all (HOR-9107, `appCheck`): a copy of the game run by another app (the
// copy that runs our patched code from a folder on stock Electron) isn't packaged, or runs under another
// executable, name or app path. Such a run starts `foreign` (online/src/integrity.ts), and the server replays nothing of
// its account.
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';

/** The hash's file, beside app.asar in the app's resources. */
export const HASH_FILE = 'app.asar.sha256';

/** What the check needs of a file system. */
export interface HashFs {
  createReadStream(path: string): AsyncIterable<Buffer | string>;
  readFileSync(path: string, encoding: 'utf8'): string;
}

/** A file's SHA-256, hex, read as a stream. */
export async function sha256File(path: string, fs: Pick<HashFs, 'createReadStream'>) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * What the check found: `ok`; `patched`, its app.asar not its build's or its hash's file gone; `unreadable`, a file there
 * that couldn't be read (HOR-4054: something such as an antivirus scan holding it as the app starts). An unreadable one
 * says nothing of the app's files either way. Before the files (`appCheck`, HOR-9107): `unpackaged`, Electron running a
 * folder (our own `npm run desktop:dev`, or another app's copy: the page tells them apart by its build, diagnostics.ts
 * asarWord); `foreign`, a packaged app that isn't ours (another executable, name or app path).
 */
export type AsarState = 'ok' | 'patched' | 'unreadable' | 'unpackaged' | 'foreign';

/** The check's answer, and why for COPY DIAGNOSTICS: "no app.asar.sha256", "app.asar: EBUSY". */
export interface AsarCheck {
  state: AsarState;
  detail?: string;
}

/** A read's error code (EBUSY, EPERM), or its message. */
const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code?.toString() ?? String(error);

/** Whether the app's app.asar is its build's. */
export async function asarCheck(resources: string, fs: HashFs): Promise<AsarCheck> {
  let expected: string;
  try {
    expected = fs.readFileSync(join(resources, HASH_FILE), 'utf8').trim();
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return { state: 'patched', detail: `no ${HASH_FILE}` };
    return { state: 'unreadable', detail: `${HASH_FILE}: ${codeOf(error)}` };
  }
  try {
    return (await sha256File(join(resources, 'app.asar'), fs)) === expected ? { state: 'ok' } : { state: 'patched', detail: `app.asar isn't its ${HASH_FILE}` };
  } catch (error) {
    return { state: 'unreadable', detail: `app.asar: ${codeOf(error)}` };
  }
}

/** What `appCheck` reads of the running app: Electron's app.isPackaged, process.execPath, app.getAppPath(), app.getName(). */
export interface RunningApp {
  packaged: boolean;
  execPath: string;
  appPath: string;
  name: string;
}

/**
 * Whether the running app is ours (HOR-9107), before its files are hashed: null where it is (the files' check says the
 * rest); else `unpackaged`, or `foreign` with what differs. Ours runs packaged, from its own app.asar, under the
 * executable electron-builder names for `productName` (Windows' "D2 Survivors.exe", the Mac's "D2 Survivors" inside its
 * .app; Linux's `linuxExecutable`, desktop/electron-builder.json linux.executableName), and calls itself `productName`.
 */
export function appCheck(running: RunningApp, productName: string, linuxExecutable = 'd2-survivors'): AsarCheck | null {
  if (!running.packaged) return { state: 'unpackaged' };
  const exe = basename(running.execPath.replace(/\\/g, '/')).replace(/\.exe$/i, '');
  const apart = [
    exe !== productName && exe !== linuxExecutable ? `executable ${exe}` : null,
    basename(running.appPath.replace(/\\/g, '/')) !== 'app.asar' ? 'not run from app.asar' : null,
    running.name !== productName ? `named ${running.name}` : null,
  ].filter((part): part is string => part !== null);
  return apart.length ? { state: 'foreign', detail: apart.join(', ').slice(0, 120) } : null;
}

/**
 * The word a players' replay lease carries (HOR-9107, desktop/replays.ts), as the page's integrity note says it
 * (diagnostics.ts asarWord): `foreign` for another app's, and for an unpackaged one but on a dev build (`build` "dev",
 * our own `npm run desktop:dev`, which only staging serves); `ok` otherwise, the files' own check being the run notes'.
 */
export function leaseWord(state: AsarState | null, build: string): 'ok' | 'foreign' {
  return state === 'foreign' || (state === 'unpackaged' && build !== 'dev') ? 'foreign' : 'ok';
}

/** asarCheck's state alone. */
export const asarState = async (resources: string, fs: HashFs) => (await asarCheck(resources, fs)).state;

/**
 * The check, done once as the app opens: `latest` is its answer, for COPY DIAGNOSTICS, null till it's in. (The old
 * leaderboard's runs asked it again while it was unreadable, and marked a patched app's: HOR-2866; the app sends none
 * since HOR-7493, and the asking went with them in HOR-7529.)
 */
export function asarIntegrity(check: () => Promise<AsarCheck>) {
  let latest: AsarCheck | null = null;
  void check().then((found) => (latest = found));
  return { latest: () => latest };
}

/** COPY DIAGNOSTICS' words for it: "ok", "patched (no app.asar.sha256)", "unreadable (app.asar: EBUSY)", "unpackaged", "foreign (executable electron)". */
export const describeAsar = (found: AsarCheck) => (found.detail ? `${found.state} (${found.detail})` : found.state);
