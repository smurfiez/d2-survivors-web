// D2's Alt (HOR-726): while it's held, every item on the floor shows its name, the magic ones however far, where
// otherwise a magic item is named only near the hero (pickups.ts MAGIC_LABEL_REACH). The pad's SHOW ITEMS button
// (gamepad.ts) does the same while held, and Options' SHOW ITEMS keeps it on, for a phone, which has no Alt. A setting of
// this browser's, kept in localStorage as AUTO STATS is (autoStats.ts). Off by default.
const KEY = 'd2s:show-items';

let on: boolean | null = null;

/** Whether Options keeps every item's name showing. */
export function showItemsOption(): boolean {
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
export function setShowItemsOption(value: boolean) {
  on = value;
  try {
    if (value) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // No storage (a private window's, blocked): on for this page only.
  }
}
