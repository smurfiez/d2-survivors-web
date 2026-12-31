// Before the game's page loads a file (HOR-491, HOR-497): whether it plays, goes to the setup screen (setup.html) or
// shows the plain page (plain.ts), by the site's hosted-files switch (site.ts).
//   - The desktop app plays: its d2/ is the player's own extraction already.
//   - Own files picked and whole: plays, the service worker serving them at d2/. Stored files that aren't whole, or a
//     new build that extracts some parts differently: the setup, to extract those again.
//   - The switch on (HOR-497's transition, and a local server's public/d2 for a tool or ?hosted=1): HOR-491's choice
//     as it was. A first plain visit on a browser that can import goes to the setup, which offers the hosted files
//     too (with their warning); the hosted files picked, a phone, a page a tool opens or drives plays from d2/. A
//     phone that once brought its own files in plays the hosted ones again: it can't refresh its own (HOR-2292).
//   - The switch off (the cut-off): anyone else, a phone, a computer or a browser that can't import, gets the plain
//     page that says the hosted version has ended (HOR-5702): the way to their own files (the setup) or the desktop
//     app, and their Softcore save to download. No way into the game from there.
// `?setup` opens the setup whatever was picked, and `?saves` SAVES alone (the plain page), with no game files.
import { IN_APP } from './moved.ts';
import { filesChoice, setFilesChoice, type FilesChoice } from './choice.ts';
import { canImport, Importer, siteUrl } from './importer.ts';
import type { PlainKind, Reach } from './plain.ts';
import type { Site } from '../site.ts';

/**
 * What the game's page does: play, or show the plain page of that kind, with what this browser can do about its own
 * files. Never resolves while it goes to setup.
 */
export type Entry = { play: true } | { play: false; plain: PlainKind; reach: Reach };

/**
 * Where the gate sends a page, once the site's switch is read, before the stored files are looked at: `play`; `setup`;
 * `drop`, the own files given up for the hosted ones (dropsOwnFiles); `own`, played if the stored files are whole and
 * served; `ended`, the plain page that says the hosted version has ended (HOR-5702).
 */
export type Route = 'play' | 'setup' | 'drop' | 'own' | 'ended';

const PLAY: Entry = { play: true };
/** Kept for one reload, so a page the service worker didn't take reloads once, not forever. */
const RELOADED = 'd2s:own-files-reloaded';
/** Whether the service worker served this page as it loaded: when d2url.ts decided its files' names (startsAgain). */
const CONTROLLED_AT_LOAD = typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller;

/** A phone or tablet: its browser can't pick a folder, and it holds no Diablo II install (HOR-495). */
export function onPhone() {
  return matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
}

export async function ownFilesGate(site: Promise<Site>): Promise<Entry> {
  if (IN_APP) return PLAY;
  // The browser shim already has a whole active generation served at d2/ (own files in OPFS, or the Android shell's
  // app-private store): it plays, whatever the hosted-files switch or the device says.
  if ((globalThis as { __d2ShimActive?: boolean }).__d2ShimActive === true) return PLAY;
  const query = new URLSearchParams(location.search);
  const importable = canImport() && !onPhone();
  const choice = filesChoice();
  if (importable && choice === 'own') {
    // Kept registered (and updated with the site): it serves the stored files.
    navigator.serviceWorker.register(siteUrl('sw.js'), { scope: siteUrl().href }).catch(() => {});
  }
  if (importable && query.has('setup')) return toSetup('');
  if (query.has('saves')) return { play: false, plain: 'saves', reach: reach(importable) };
  const { hostedFiles } = await site;
  const way = route(importable, choice, hostedFiles, !location.search && !navigator.webdriver);
  if (way === 'ended') return { play: false, plain: 'ended', reach: reach(importable) };
  if (way === 'setup') return toSetup('');
  if (way === 'play') return PLAY;
  if (way === 'drop') {
    // A phone that once brought its own files in (HOR-2292): it can't read the folder again, so files from an older
    // build would stay, Cain's objects and newer uniques drawn as placeholders. It plays the hosted files instead.
    setFilesChoice('hosted');
    const workers = (await navigator.serviceWorker?.getRegistrations?.().catch(() => [])) ?? [];
    await Promise.all(workers.map((worker) => worker.unregister().catch(() => false)));
    // The page's files still come through the worker it was opened with: once more, without it (the choice is hosted
    // now, so the reload doesn't come back here).
    if (navigator.serviceWorker?.controller) {
      location.reload();
      return new Promise(() => {});
    }
    return PLAY;
  }
  // Own files picked: played once they're whole and the service worker serves them.
  const state = await storedState();
  if (state !== 'ok') return toSetup(state);
  if (await controlled()) {
    // Taken over only now (HOR-2524): once more, under the worker, so the files go by their own names.
    if (startsAgain(CONTROLLED_AT_LOAD, true) && !once()) {
      location.reload();
      return new Promise(() => {});
    }
    forget();
    return PLAY;
  }
  // Not served by the worker (a hard reload bypasses it): once more, the ordinary way, else the setup sorts it out.
  if (!once()) {
    location.reload();
    return new Promise(() => {});
  }
  return hostedFiles ? PLAY : toSetup('');
}

/**
 * The gate's route (Route) for a page with no ?setup or ?saves: `importable`, the browser can bring its own files in
 * (not a phone); `choice`, the files it picked; `hostedFiles`, the site's switch; `plainVisit`, a visit with no query
 * that no tool drives.
 *   - The switch on: a phone that once brought its own files in drops them (HOR-2292); own files picked are checked;
 *     a first plain visit on a browser that can import goes to the setup, to choose; anything else plays d2/.
 *   - The switch off: own files picked on a browser that can import are checked, and a stored extraction that isn't
 *     whole goes to the setup from there. Everyone else gets the page that says the hosted version has ended, whatever
 *     the device or the files once picked (HOR-5702): nothing plays d2/, and the setup is one click from it.
 */
export function route(importable: boolean, choice: FilesChoice | null, hostedFiles: boolean, plainVisit: boolean): Route {
  if (dropsOwnFiles(importable, choice, hostedFiles)) return 'drop';
  if (importable && choice === 'own') return 'own';
  if (!hostedFiles) return 'ended';
  return importable && plainVisit && choice === null ? 'setup' : 'play';
}

/** What this browser can do about its own files, for the plain page: bring them in, or why not (a phone, a browser). */
function reach(importable: boolean): Reach {
  return importable ? 'import' : onPhone() ? 'phone' : 'browser';
}

/** Whether the service worker serves this page, waiting a moment for a first one to claim it. */
async function controlled() {
  if (navigator.serviceWorker.controller) return true;
  await Promise.race([
    new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]);
  return !!navigator.serviceWorker.controller;
}

/**
 * Whether the page gives up the player's own files for the hosted ones (HOR-2292): own files chosen on a browser that
 * can't import them (a phone), while the site hosts its files. It can't refresh them when a build extracts some parts
 * differently, and it holds no Diablo II to read again.
 */
export function dropsOwnFiles(importable: boolean, choice: FilesChoice | null, hostedFiles: boolean) {
  return !importable && choice === 'own' && hostedFiles;
}

/**
 * Whether the page loads again before it plays with the player's own files (HOR-2524): the service worker took it over
 * after it loaded (controlled() waited for it). d2url.ts names the d2/ files as the page loads, the hosted copy's names
 * then (WebP twins under hashes), which the player's own extraction, PNGs alone, doesn't have: the worker answered every
 * image with a 404, D2's fonts among them, and the plain class select stood in with no heroes drawn.
 */
export function startsAgain(controlledAtLoad: boolean, controlledNow: boolean) {
  return !controlledAtLoad && controlledNow;
}

/** True the second time in a row this tab gets here: it reloaded already. */
function once() {
  try {
    if (sessionStorage.getItem(RELOADED)) {
      sessionStorage.removeItem(RELOADED);
      return true;
    }
    sessionStorage.setItem(RELOADED, '1');
    return false;
  } catch {
    return true;
  }
}

function forget() {
  try {
    sessionStorage.removeItem(RELOADED);
  } catch {
    // No storage: nothing kept.
  }
}

/** What the import worker makes of the stored files: ok, or why not (desktop/parts.ts DataState). */
async function storedState() {
  const importer = new Importer();
  try {
    return (await Promise.race([importer.status(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000))]))?.check.state ?? 'ok';
  } catch {
    return 'ok';
  } finally {
    importer.close();
  }
}

function toSetup(reason: string): Promise<never> {
  location.replace(new URL(`/setup.html${reason ? `?reason=${reason}` : ''}`, location.origin));
  return new Promise(() => {});
}
