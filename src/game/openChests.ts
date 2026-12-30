// GAME OPTIONS' AUTO OPEN CHESTS (the owner, 31 Dec): as an act's portal opens, the unopened chests still on its floor
// open by themselves (pickups.ts openEndChests), queued like a chest the hero walked onto, instead of lying there for her
// to walk onto. Off, they lie where they fell and come along through the portal as before. On by default. A setting of
// this browser's, kept in localStorage as PULL LOOT is (endPull.ts).
const KEY = 'd2s:auto-open-chests';

let on: boolean | null = null;
/** Told of each change (Game.ts: a run's input log keeps it, as PULL LOOT's, since it changes what plays). */
let watcher: ((value: boolean) => void) | null = null;

/** The one watcher of AUTO OPEN CHESTS's changes. */
export function watchOpenChests(fn: ((value: boolean) => void) | null) {
  watcher = fn;
}

/** Whether the act's end opens its unopened chests by itself. */
export function openChests(): boolean {
  if (on === null) {
    try {
      on = localStorage.getItem(KEY) !== '0';
    } catch {
      on = true;
    }
  }
  return on;
}

/** Turns it on or off, kept for next time where the browser lets it. */
export function setOpenChests(value: boolean) {
  const was = openChests();
  on = value;
  if (was !== value) watcher?.(value);
  try {
    if (value) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '0');
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** Forgets the cached setting, so the next read comes from storage again (tests). */
export function reloadOpenChests() {
  on = null;
}
