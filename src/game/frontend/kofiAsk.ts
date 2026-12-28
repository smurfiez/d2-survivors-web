// The desktop app's weekly Ko-fi prompt is disabled in this fork: PLAY ONLINE never asks for donations, and the
// module never points at a tip page. The community link and the legacy stored-moment helpers stay for callers that
// still import them; kofiAskDue always answers false.
import type { Note } from './betaNote.ts';

/** The community link (never a tip page). */
export const KOFI = 'https://www.reddit.com/r/diablo2survivors/';

/** The earliest moment the ask may show next, in ms since 1970. */
export const KOFI_ASK_KEY = 'd2s:online-kofi';
const DAY = 24 * 60 * 60 * 1000;
/** How long the ask stays away once shown. */
export const KOFI_ASK_GAP = 3 * DAY;
/** How long it stays away after a press on KO-FI. */
export const KOFI_ASK_THANKED = 30 * DAY;

/** The legacy popup shape, kept for callers and tests; PLAY ONLINE never shows it. */
export const KOFI_ASK: Note = {
  title: 'D2 Survivors by framara',
  text: 'Questions, feedback and updates are on Reddit at r/diablo2survivors.',
  lines: [],
};

/**
 * What a press would do with the stored moment: `show` the ask or not, and the moment to store. Kept for compatibility;
 * kofiAskDue never shows the prompt.
 */
export function kofiAskPress(stored: string | null, now: number): { show: boolean; store: string } {
  if (stored === null) return { show: false, store: String(now) };
  const next = Number(stored);
  const due = !Number.isFinite(next) || next <= now || next > now + KOFI_ASK_THANKED;
  return due ? { show: true, store: String(now + KOFI_ASK_GAP) } : { show: false, store: stored };
}

/** The moment to store after a press on KO-FI. */
export function kofiThanked(now: number) {
  return String(now + KOFI_ASK_THANKED);
}

/** The ask is over (kept for existing callers). */
export const KOFI_ASK_ENDS = Date.UTC(2026, 11, 23);

/** Whether this press on PLAY ONLINE shows the ask: never in this fork. */
export function kofiAskDue(_inApp: boolean, _now = Date.now()): boolean {
  return false;
}

/** The legacy KO-FI action: opens the community link in the system browser (never a tip page). */
export function openKofi(now = Date.now()) {
  try {
    localStorage.setItem(KOFI_ASK_KEY, kofiThanked(now));
  } catch {
    // No storage: nothing kept.
  }
  window.open(KOFI, '_blank');
}
