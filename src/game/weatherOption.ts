// VIDEO OPTIONS' WEATHER (HOR-4916): D2's rain and snow (weather.ts), on by default. A setting of this browser's, kept in
// localStorage as SHOW ITEMS is (showItems.ts). A phone's lighter start (HOR-1249, sessionTrail.ts startsLighter) has it
// off for that page, whatever was kept, until the player turns it on there.
import { startsLighter } from './sessionTrail.ts';

const KEY = 'd2s:weather';

let kept: boolean | null = null;
/** Set on this page, which a lighter start's default gives way to. */
let chosen: boolean | null = null;

/** Whether rain and snow are drawn and heard. */
export function weatherOption(): boolean {
  if (chosen !== null) return chosen;
  if (startsLighter()) return false;
  if (kept === null) {
    try {
      kept = localStorage.getItem(KEY) !== '0';
    } catch {
      kept = true;
    }
  }
  return kept;
}

/** Turns it on or off, kept for next time where the browser lets it. */
export function setWeatherOption(value: boolean) {
  chosen = kept = value;
  try {
    if (value) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '0');
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** Forgets the cached setting, so the next read comes from storage again (tests). */
export function reloadWeatherOption() {
  kept = chosen = null;
}
