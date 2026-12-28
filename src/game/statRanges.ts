// What each rolled property of an item could roll (HOR-3192: Discord's request to show stat ranges on gear with ALT): the item
// box writes it after the line in grey, "[10-30]" (items.ts ItemLine.range), while Alt is held over it, on the Shift
// compare's boxes (character.ts), or always with Options' STAT RANGES on, for a phone or a pad, which has no Alt. D2
// shows none; the mods players know do (PD2, d2.io). A setting of this browser's, kept in localStorage as SHOW ITEMS is
// (showItems.ts). Off by default.
import { isKey } from './keys.ts';

const KEY = 'd2s:stat-ranges';

let on: boolean | null = null;
let alt = false;
const watchers = new Set<() => void>();

/** Whether Options keeps every item box's ranges showing. */
export function statRangesOption(): boolean {
  if (on === null) {
    try {
      on = localStorage.getItem(KEY) === '1';
    } catch {
      on = false;
    }
  }
  return on;
}

/** Turns it on or off, kept for next time where the browser lets it. */
export function setStatRangesOption(value: boolean) {
  on = value;
  try {
    if (value) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // No storage (a private window's, blocked): on for this page only.
  }
  tell();
}

/** Whether the boxes up now show their ranges: Alt held, the Shift compare (`comparing`), or the option on. */
export function rangesShown(comparing = false): boolean {
  return alt || comparing || statRangesOption();
}

/** Calls `redraw` whenever Alt comes or goes (and the option changes), for the box up now to show its ranges or not. */
export function watchRanges(redraw: () => void) {
  listen();
  watchers.add(redraw);
}

function tell() {
  for (const redraw of watchers) redraw();
}

let listening = false;
function listen() {
  if (listening || typeof addEventListener !== 'function') return;
  listening = true;
  const key = (down: boolean) => (e: KeyboardEvent) => {
    // SHOW ITEMS' key on Options' KEYBOARD (Alt, HOR-5672).
    if (!isKey(e, 'showItems') || alt === down) return;
    alt = down;
    tell();
  };
  addEventListener('keydown', key(true), true);
  addEventListener('keyup', key(false), true);
  // Let go unseen as the window lost focus (Alt+Tab).
  addEventListener('blur', () => {
    if (!alt) return;
    alt = false;
    tell();
  });
}
