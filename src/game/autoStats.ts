// Options' AUTO STATS (HOR-389): a level-up that offers only attribute points banks them as D2's unspent stat points;
// with this on they go at once, three to the stat the build's damage takes for one to Vitality (upgrades.ts autoAssign,
// damageAttribute, HOR-1175: Energy for spells, the weapon's stat for weapon skills, HOR-2383: Strength for the Druid's
// beasts, HOR-2963: Energy for the Necromancer's summons, which are spells),
// instead of waiting for the character screen's "+". Off by default. A setting of this browser's, kept in localStorage as the volumes are.
const KEY = 'd2s:auto-stats';

let on: boolean | null = null;
/** Told of each change (Game.ts: a run's input log keeps it, HOR-7086, since it changes what plays). */
let watcher: ((value: boolean) => void) | null = null;

/** The one watcher of AUTO STATS's changes. */
export function watchAutoStats(fn: ((value: boolean) => void) | null) {
  watcher = fn;
}

/** Whether banked stat points are assigned by themselves. */
export function autoStats(): boolean {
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
export function setAutoStats(value: boolean) {
  const was = autoStats();
  on = value;
  if (was !== value) watcher?.(value);
  try {
    if (value) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // No storage (a private window's, blocked): on for this page only.
  }
}
