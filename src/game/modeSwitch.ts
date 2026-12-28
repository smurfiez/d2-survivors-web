// Going between Softcore and Hardcore (HOR-3532, docs/design/2026-10-26-hardcore.md "Two saves"). The page's mode is
// saveMode.ts's, fixed here as the page opens (settleMode, from main.ts once the page holds the play lock) and never
// changed while it lives. A switch writes the save, sets the stored mode, and reloads into the other mode's camp under
// D2's loading screen (Game.switchMode, reloadInto), as resume.ts continueAfterReload reloads into a run: nothing in
// memory crosses.
//
// - Hardcore needs a save that holds: where the browser refuses the save (a private window, site data blocked:
//   saveTrouble.ts) or has no Web Locks (oneTab.ts: two tabs could each hold her), it doesn't open, and a stored
//   Hardcore mode opens Softcore instead, with a word on the main menu. A death the game can't write isn't a death.
// - On Safari outside a Home Screen app (keepSave.ts), going to Hardcore warns first: Safari deletes the site's data
//   after 7 days without a visit, and the Hardcore heroes with it, and no code can keep a copy.
// - No Hardcore run starts on a page with a play-changing parameter or under automation, dev builds aside
//   (hardcoreRunRefusal, HOR-3539): the waypoint says so instead.
// - The way in for now is ?mode=hardcore (or =softcore) in a dev build or the preview, and `game.switchMode` in the
//   console; the Dark Wanderer in the camp is HOR-3538's.
import { diagnostics } from './diagnostics.ts';
import { onSafari, saveBrowser, type SaveBrowser } from './keepSave.ts';
import { leaveOnPurpose } from './leaveGuard.ts';
import { cleanPage } from './quests.ts';
import { fixMode, hardcore, MODE_KEY, saveMode, storedMode, storeMode, type SaveMode } from './saveMode.ts';
import { tell, type SaveNote } from './saveTrouble.ts';

/** Why Hardcore won't open in this browser. */
export const HARDCORE_CLOSED_LINE = 'Hardcore needs this browser to keep its save.';
/** The main menu's popup as a stored Hardcore mode opens Softcore instead. */
export const HARDCORE_CLOSED_NOTE: SaveNote = {
  title: 'Hardcore needs this browser to keep its save',
  text: "Its storage is turned off or full, or it can't keep the game to one tab. Softcore opens instead, and your Hardcore heroes stay as they were.",
};
/** Safari's warning before Hardcore, outside a Home Screen app. */
export const SAFARI_HARDCORE_LINE =
  "Safari deletes this site's data after 7 days without a visit, and your Hardcore heroes with it. Add the game to your Home Screen, or play Hardcore in the desktop app.";
/** SAVES in Hardcore, in place of its export and import. */
export const NO_CODES_LINE = "Hardcore saves stay where they're played: they can't be exported or imported.";

/** Why the waypoint starts no Hardcore run on this page (HOR-3539). */
export const HARDCORE_TEST_PAGE_LINE = "Hardcore runs don't start on a test page";

/**
 * Why no Hardcore run starts on this page (HOR-3539, docs/design/2026-10-26-hardcore.md "1. The save"), or null: one
 * with a play-changing parameter (quests.ts PLAY_PARAMS) or a browser under automation, the harness's among them, as
 * Cain's quests don't count there. A dev build starts one anywhere. Softcore's runs start as ever.
 */
export function hardcoreRunRefusal(search = globalThis.location?.search ?? '', dev = !!import.meta.env.DEV, webdriver = globalThis.navigator?.webdriver === true): string | null {
  if (!hardcore() || dev) return null;
  return cleanPage(search, false, webdriver) ? null : HARDCORE_TEST_PAGE_LINE;
}

/** The tab's word that the page reloading is to open in the camp (sessionStorage: this tab alone). */
const CAMP_AFTER_RELOAD = 'd2s:camp-after-reload';
/** The URL parameter that sets the mode in a dev build or the preview. */
const MODE_PARAM = 'mode';

/** Whether this page holds the play lock (oneTab.ts holdPlay), as settleMode was told. */
let locked = false;

/** Whether localStorage keeps what's written to it: false where it throws (a private window's, site data blocked). */
export function storageHolds(): boolean {
  try {
    const probe = `${MODE_KEY}/probe`;
    localStorage.setItem(probe, '1');
    const held = localStorage.getItem(probe) === '1';
    localStorage.removeItem(probe);
    return held;
  } catch {
    return false;
  }
}

/** Why Hardcore can't open here (HARDCORE_CLOSED_LINE), or null: storage that holds, and the play lock held. */
export function hardcoreRefusal(holdsLock = locked): string | null {
  return holdsLock && storageHolds() ? null : HARDCORE_CLOSED_LINE;
}

/** Safari's warning before going to Hardcore, outside a Home Screen app and the desktop app; null elsewhere. */
export function hardcoreWarning(browser: SaveBrowser = saveBrowser()): string | null {
  return onSafari(browser.userAgent) && !browser.standalone && !browser.desktop ? SAFARI_HARDCORE_LINE : null;
}

/** ?mode=hardcore or ?mode=softcore, where it's honoured (`allowed`: a dev build or the preview); else null. */
export function modeAsked(search: string, allowed: boolean): SaveMode | null {
  if (!allowed) return null;
  const asked = new URLSearchParams(search).get(MODE_PARAM);
  return asked === 'hardcore' || asked === 'softcore' ? asked : null;
}

/**
 * Fixes the page's mode as it opens, before anything reads a save: the stored one (with ?mode= in a dev build or the
 * preview stored first), unless that's Hardcore and it can't hold here (`holdsLock`: the play lock is this page's),
 * when Softcore opens, the stored mode goes back to it and the main menu says why.
 */
export function settleMode(holdsLock: boolean, search = globalThis.location?.search ?? '', allowed = !!(import.meta.env.DEV || import.meta.env.VITE_PREVIEW)): SaveMode {
  locked = holdsLock;
  const asked = modeAsked(search, allowed);
  if (asked) storeMode(asked);
  let mode = storedMode();
  if (mode === 'hardcore' && hardcoreRefusal(holdsLock)) {
    mode = 'softcore';
    storeMode(mode);
    tell('hardcore:closed', HARDCORE_CLOSED_NOTE);
    diagnostics.note('warn', 'save: Hardcore needs storage that holds and Web Locks; Softcore opened instead');
  }
  if (!fixMode(mode)) diagnostics.note('error', `save: the mode was read before it was settled; ${saveMode()} it stays`);
  return saveMode();
}

/** The page is about to reload into `to`'s camp: the stored mode set, the camp asked for. False where storage refused. */
export function reloadInto(to: SaveMode): boolean {
  if (!storeMode(to)) return false;
  try {
    sessionStorage.setItem(CAMP_AFTER_RELOAD, to);
  } catch {
    // No session storage: the reload goes to the title, in the new mode all the same.
  }
  // A ?mode= on the page would set the mode back as it reloads.
  try {
    const url = new URL(location.href);
    if (url.searchParams.has(MODE_PARAM)) {
      url.searchParams.delete(MODE_PARAM);
      history.replaceState(history.state, '', url);
    }
  } catch {
    // No history to change: the parameter stays.
  }
  leaveOnPurpose(() => location.reload());
  return true;
}

/** The page about to reload goes into `mode`'s camp (an online page's way in and out, online/page.ts); null: the title. */
export function campAfterReload(mode: SaveMode | null) {
  try {
    if (mode) sessionStorage.setItem(CAMP_AFTER_RELOAD, mode);
    else sessionStorage.removeItem(CAMP_AFTER_RELOAD);
  } catch {
    // No session storage: the reload goes to the title.
  }
}

/** Once, as the page loads: whether a switch's reload asked for the camp, in this page's mode. */
export function takeCampAfterReload(): boolean {
  try {
    const to = sessionStorage.getItem(CAMP_AFTER_RELOAD);
    sessionStorage.removeItem(CAMP_AFTER_RELOAD);
    return to === saveMode();
  } catch {
    return false;
  }
}

/** For tests: the page as it opened, holding no lock. */
export function resetModeSwitch() {
  locked = false;
}
