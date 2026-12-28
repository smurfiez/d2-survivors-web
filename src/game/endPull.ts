// GAME OPTIONS' PULL LOOT (HOR-8113, the owner, 17 Nov: "make the end-of-run item pull an option, on by default"): as an
// act's portal opens, its gear and unopened chests fly to a pile round the hero (HOR-8004, pickups.ts pullEndPile). Off,
// they lie where they fell. Its gems, gold, keys, organs and essences come to her either way (pullActFloor). On by
// default. A setting of this browser's, kept in localStorage as AUTO STATS is (autoStats.ts).
const KEY = 'd2s:end-pull';

let on: boolean | null = null;
/** Told of each change (Game.ts: a run's input log keeps it, as AUTO STATS's, since it changes what plays). */
let watcher: ((value: boolean) => void) | null = null;

/** The one watcher of PULL LOOT's changes. */
export function watchEndPull(fn: ((value: boolean) => void) | null) {
  watcher = fn;
}

/** Whether the act's end pulls its gear and chests to the hero. */
export function endPull(): boolean {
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
export function setEndPull(value: boolean) {
  const was = endPull();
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
export function reloadEndPull() {
  on = null;
}
