// The stash's Gems tab (2027-01-02): jewels ("gems") kept in a 10×12 account-wide tab of their own, between the six
// shared tabs and Uniques (itemGrid.ts GEMS_TAB). This module holds the collect helpers the Collect gems button and
// the collectGems save action share, and the lines the Gems tab and its button say.
import type { ClassName } from './classes/kit.ts';
import { GEMS_TAB, lift, put, roomFor, STASH } from './itemGrid.ts';
import { isJewel, type Item } from './items.ts';
import type { Save } from './meta.ts';

/** The big stone's hover line on the Gems tab: what Collect gems does. */
export const COLLECT_GEMS_BUTTON = 'Put every jewel from your inventory in the Gems tab';
/** The Gems tab's note under the grid, as the shared tabs say every hero can reach them. */
export const GEMS_TAB_NOTE = 'Only jewels go here';
/** Refused when the Gems tab has no room for another jewel. */
export const GEMS_TAB_FULL = 'No room in the Gems tab';
/** The Collect gems button's line with nothing to collect. */
export const GEMS_NONE = 'No jewels to collect';

/** Every jewel in `cls`'s inventory, in the inventory's order. */
export function inventoryJewels(save: Save, cls: ClassName): Item[] {
  return (save.inventoryByClass[cls] ?? []).filter(isJewel);
}

/**
 * Moves every jewel in `cls`'s inventory into the Gems tab, in inventory order, until the tab is full; the jewels left
 * over stay in the inventory. The Gems tab's list is made only once a jewel moves. Returns the moved jewels.
 */
export function collectJewels(save: Save, cls: ClassName): Item[] {
  const bag = save.inventoryByClass[cls] ?? [];
  const moved: Item[] = [];
  for (const jewel of bag.filter(isJewel)) {
    const cell = roomFor(save.stashTabs[GEMS_TAB] ?? [], jewel, STASH);
    if (!cell) break;
    const gems = (save.stashTabs[GEMS_TAB] ??= []);
    lift(bag, jewel);
    put(gems, jewel, cell);
    moved.push(jewel);
  }
  return moved;
}

/** The Collect gems button's line: how many jewels the inventory holds. */
export const collectGemsLine = (count: number): string => (count <= 0 ? GEMS_NONE : count === 1 ? '1 jewel to collect' : `${count} jewels to collect`);

/** A finger's second-tap prompt on the Collect gems button, while jewels wait in the inventory. */
export const collectGemsTapAgain = (count: number): string | undefined => (count > 0 ? 'Tap again to collect them' : undefined);

/** What the hero says after Collect gems put `count` jewels in the Gems tab. */
export const collectedGemsLine = (count: number): string => (count === 1 ? '1 jewel put in the Gems tab' : `${count} jewels put in the Gems tab`);
