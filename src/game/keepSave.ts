// Keeping the website's save (HOR-1255, HOR-2929). The save is localStorage only, and a browser can lose it in ways the
// game can't see: Safari deletes it on its own (WebKit's 7-day cap on script-writable storage, Safari 13.1 and later,
// iOS and the Mac: a site's storage goes after 7 days of Safari use without a visit, a Home Screen app exempt; and a
// private tab's, which goes when it closes while every write succeeds), and any browser can come back from a crash with
// it gone (a Chrome player lost every hero so). So:
//
// - As the game opens, it asks the browser to keep its storage (navigator.storage.persist()), which only the own-files
//   setup did, for the files. Chrome and Safari answer on their own; Firefox asks the player in a doorhanger as the page
//   opens, for storage it doesn't evict outside pressure, so not there.
// - On the website (never in the desktop app, which keeps its own copy, desktop/saveCopy.ts), while the save holds
//   progress and hasn't been exported for a while, the offline screen (PLAY OFFLINE's, between the main menu and the
//   camp, where SAVES went from the main menu, HOR-7547) says why over its column; SAVES says it again. A while is
//   EXPORT_EVERY days on Safari (outside a Home Screen app, where it's never due), its cap, and
//   EXPORT_EVERY_ELSEWHERE days on any other browser; and a day after a big step since the last export (Hell's Baal
//   killed, a new best Terror tier: bigSteps). An export (the code copied, or saved as a file) quiets it.
// - The website also keeps backup copies of the save in IndexedDB (webCopy.ts, HOR-2928), but clearing the site's data
//   takes those too: only a file is the player's own.
import { hasProgress, type Save } from './meta.ts';

/** Days after an export before Safari's player is reminded again: WebKit's cap. */
export const EXPORT_EVERY = 7;
/** Days after an export before another browser's player is reminded again (HOR-2929). */
export const EXPORT_EVERY_ELSEWHERE = 14;
/** Days after an export before a big step since reminds again. */
export const STEP_AFTER = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
/** When SAVES last exported the save (ms since 1970), for the reminder. */
const EXPORTED_KEY = 'd2s:saves-exported';
/** The save's bigSteps as it was exported. */
const STEPS_KEY = 'd2s:saves-exported-steps';

/** The offline screen's line over its column while the reminder is due, on Safari. */
export const SAVES_LINE = 'Safari may delete this save after a week away: save it as a file in SAVES';
/** SAVES' own line while it's due, on Safari. */
export const SAVES_HINT =
  "Safari deletes a website's saved data after 7 days without a visit, and a private tab's when it closes. Save this as a file to keep it, or add the game to your Home Screen (Share, then Add to Home Screen), where Safari keeps it.";
/** The offline screen's line over its column while the reminder is due, on any other browser (HOR-2929). */
export const KEEP_LINE = 'Keep a copy of your save: save it as a file in SAVES';
/** SAVES' own line while it's due, on any other browser. */
export const KEEP_HINT =
  'Your save is kept only in this browser. A crash or clearing its data can lose it. Save it as a file now and then, and keep the file somewhere safe.';

/** What the reminder needs to know of the browser. */
export interface SaveBrowser {
  userAgent: string;
  /** Opened from the Home Screen (iOS's navigator.standalone, or display-mode standalone). */
  standalone: boolean;
  /** The desktop app, whose save is Chromium's on disk. */
  desktop: boolean;
}

export function saveBrowser(): SaveBrowser {
  const nav = globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined;
  let standalone = nav?.standalone === true;
  try {
    standalone ||= globalThis.matchMedia?.('(display-mode: standalone)').matches === true;
    standalone ||= globalThis.matchMedia?.('(display-mode: fullscreen)').matches === true;
  } catch {
    // No matchMedia: not a Home Screen app.
  }
  return { userAgent: nav?.userAgent ?? '', standalone, desktop: globalThis.location?.protocol === 'app:' };
}

/** Safari itself, on iOS or the Mac: not Chrome, Firefox, Edge or Opera, which name themselves (on iOS too). */
export function onSafari(userAgent: string) {
  return /Version\/[\d.]+.*Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Android/.test(userAgent);
}

/** Asks the browser to keep the site's storage, save and all, as the game opens; Firefox aside (it asks the player). */
export function askToKeepSave(storage: StorageManager | undefined = globalThis.navigator?.storage, userAgent = globalThis.navigator?.userAgent ?? '') {
  if (!storage?.persist || /Firefox\//.test(userAgent)) return;
  try {
    void Promise.resolve(storage.persisted?.() ?? false)
      .then((kept) => kept || storage.persist())
      .catch(() => {});
  } catch {
    // An old or locked-down browser: the save stays as it was.
  }
}

/** The reminder's line over the offline screen's column, for `browser`. */
export function savesLine(browser: SaveBrowser = saveBrowser()) {
  return onSafari(browser.userAgent) ? SAVES_LINE : KEEP_LINE;
}

/** The reminder's line in SAVES, for `browser`. */
export function savesHint(browser: SaveBrowser = saveBrowser()) {
  return onSafari(browser.userAgent) ? SAVES_HINT : KEEP_HINT;
}

/** How far `save` has come in big steps: each class's Hell Baal killed, and every tier of each class's best Terror tier. */
export function bigSteps(save: Save) {
  let steps = 0;
  for (const slain of Object.values(save.baalSlain ?? {})) if (slain === 'hell') steps++;
  for (const record of Object.values(save.terror ?? {})) steps += record?.best ?? 0;
  return steps;
}

/** SAVES exported `save` just now (its code copied, or saved as a file). */
export function noteExported(save: Save, now = Date.now()) {
  try {
    localStorage.setItem(EXPORTED_KEY, String(now));
    localStorage.setItem(STEPS_KEY, String(bigSteps(save)));
  } catch {
    // No storage: there's no save to lose either.
  }
}

/** A number stored under `key`, or null. */
function stored(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Whether to remind the player to export `save`: on the website, not the desktop app, nor Safari's Home Screen app,
 * while the save holds progress and hasn't been exported in EXPORT_EVERY days on Safari, EXPORT_EVERY_ELSEWHERE days
 * elsewhere, or STEP_AFTER days once a big step came since. Never for Hardcore's save, which can't be exported
 * (HOR-3532).
 */
export function exportDue(save: Save, browser: SaveBrowser = saveBrowser(), now = Date.now()) {
  const safari = onSafari(browser.userAgent);
  if (save.mode === 'hc' || browser.desktop || (safari && browser.standalone) || !hasProgress(save)) return false;
  const at = stored(EXPORTED_KEY);
  if (at === null) return true;
  const days = (now - at) / DAY_MS;
  return days >= (safari ? EXPORT_EVERY : EXPORT_EVERY_ELSEWHERE) || (days >= STEP_AFTER && bigSteps(save) > (stored(STEPS_KEY) ?? 0));
}
