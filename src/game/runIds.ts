// Run ids (HOR-1647, docs/design/2026-10-21-online-coop.md §3.8): every item that enters a run (a drop, the hero's own
// gear and inventory, a buy) gets the next u32 from a counter its world keeps, the same on every machine that plays the
// run. The simulation names items by it; an item's own id (items.ts newId, the clock and the browser's numbers) is the
// save's alone. Kept beside the item, never on it, so no save ever writes one.
import type { Item } from './items.ts';

export interface RunIds {
  next: number;
  readonly ids: WeakMap<Item, number>;
}

export const newRunIds = (): RunIds => ({ next: 1, ids: new WeakMap() });

/** `item` enters the run: its run id, the next one if it had none. */
export function enterRun(world: { runIds?: RunIds }, item: Item): number {
  const runIds = (world.runIds ??= newRunIds());
  let id = runIds.ids.get(item);
  if (id === undefined) {
    id = runIds.next;
    runIds.next = (runIds.next + 1) >>> 0;
    runIds.ids.set(item, id);
  }
  return id;
}

/** `item`'s run id; undefined for one that never entered the run. */
export const runIdOf = (world: { runIds?: RunIds }, item: Item) => world.runIds?.ids.get(item);
