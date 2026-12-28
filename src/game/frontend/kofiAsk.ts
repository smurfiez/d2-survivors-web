// The desktop app's Ko-fi ask on PLAY ONLINE (HOR-8775; the owner, 29 Nov: "when pressing online play, every now and
// then show a message that this is solo dev, servers are expensive and keep them running relies on donations or
// eventually will be shut down. with dismiss and kofi buttons. in the desktop app."). D2's popup over the main menu,
// its two ways DISMISS (the safe way, Enter's and Esc's) and KO-FI, which opens Ko-fi in the system's browser; both go
// on to PLAY ONLINE's screens. Never on the first press, then at most once every 3 days, and 30 days after a press on
// KO-FI. Only the menu's own stone asks: PLAY ONLINE opening on its own (back from a sign-in, COPY MY LIVE SAVE's way
// out) never does. The website has its own panel on PLAY (src/landing/kofiPanel.ts, HOR-7852) and none here.
import type { Note } from './betaNote.ts';

/** The tip page, the website's own link (src/landing/siteText.ts KOFI). */
export const KOFI = 'https://tips.example/your-name';

/** The earliest moment the ask may show next, in ms since 1970. */
export const KOFI_ASK_KEY = 'd2s:online-kofi';
const DAY = 24 * 60 * 60 * 1000;
/** How long the ask stays away once shown. */
export const KOFI_ASK_GAP = 3 * DAY;
/** How long it stays away after a press on KO-FI. */
export const KOFI_ASK_THANKED = 30 * DAY;

/** The popup's words: the title, the ask, and a quiet line that a tip buys nothing (LEGAL.md). */
export const KOFI_ASK: Note = {
  title: 'Made by one developer',
  text: 'Online servers are expensive, and I pay for them myself. Keeping them running depends on donations, or one day they will have to shut down.',
  lines: [{ text: 'A tip unlocks nothing in the game.', color: 'grey' }],
};

/**
 * What a press on PLAY ONLINE does with the stored moment: `show` the ask or not, and the moment to store. The first
 * press ever (nothing stored) never shows and makes the next press due. A stored moment past the longest gap from now
 * (the clock moved back) counts as due, so the ask never hides longer than it should.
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

/** The ask is over: online play's end is announced (HOR-9749, 23 Dec), and no tip keeps the servers running now. */
export const KOFI_ASK_ENDS = Date.UTC(2026, 11, 23);

/** Whether this press on PLAY ONLINE shows the ask: the desktop app's alone; storage refused, or past its end, never. */
export function kofiAskDue(inApp: boolean, now = Date.now()): boolean {
  if (!inApp || now >= KOFI_ASK_ENDS) return false;
  try {
    const press = kofiAskPress(localStorage.getItem(KOFI_ASK_KEY), now);
    localStorage.setItem(KOFI_ASK_KEY, press.store);
    return press.show;
  } catch {
    return false;
  }
}

/** KO-FI: the page in the system's browser (desktop/main.ts hands a window.open of http(s) to it), and 30 days' quiet. */
export function openKofi(now = Date.now()) {
  try {
    localStorage.setItem(KOFI_ASK_KEY, kofiThanked(now));
  } catch {
    // No storage: the ask comes on its usual days.
  }
  window.open(KOFI, '_blank');
}
