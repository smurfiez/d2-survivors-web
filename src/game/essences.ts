// The essences kept in a count of their own, off every grid (HOR-8315, the owner, 19 Nov, from a suggestion on
// Discord), as Pandemonium's keys and organs are (pandemonium.ts).
//
//  - Burning Essence of Terror, Larzuk's Essence, the Charged Essence of Hatred and the Festering Essence of Destruction
//    are walked onto as gold is (Game.ts carry) and kept in `Save.essences`, every hero's at once, never on a cell.
//  - Underneath, the count is the essences' stacks as they always were (items.ts: an item each, 99 a stack, their ids
//    kept), only off the grids: every check the online server makes of essences reads them as items wherever they lie
//    (runPatch.ts essencesIn, gainsOf's stack growth, keepActed, refusedItems.ts), and keeps doing so unchanged.
//  - The inventory panel shows each kind's count beside the keys (essenceRow, d2hud.ts inventoryKeys); the Forge and
//    Tools of the Trade spend from it (forgeAnvil.ts, craftSave.ts); Larzuk's Essence is lifted off it to use
//    (saveActions.ts liftToUse, Origin `{ essences: true }`), and put down anywhere but an item it sockets it goes back.
//  - A save from before (SAVE_VERSION 21, meta.ts ESSENCE_COUNT_VERSION) has every essence stack on its grids and in the
//    hand moved into the count once (moveEssencesIn): its ids and counts as they were, so nothing is lost or made.
import { describeItem, DESTRUCTION_ESSENCE, ESSENCE, fillStacks, HATRED_ESSENCE, isEssence, newId, readItem, setCount, stackCount, STACK_MOST, TERROR_ESSENCE, type EssenceBase, type Item } from './items.ts';
import type { Save } from './meta.ts';
import type { HoverLine } from './cardLayout.ts';

/** The four essences, in the order the inventory panel shows them: the Forge's, Larzuk's, then Tools of the Trade's two. */
export const ESSENCE_KINDS: readonly EssenceBase[] = [TERROR_ESSENCE, ESSENCE, HATRED_ESSENCE, DESTRUCTION_ESSENCE];

/**
 * The most stacks the count keeps as a save is read: 99 each, far past what any climb gathers (999 of each kind would be
 * 41 stacks). What a damaged save holds past it is dropped, never the save.
 */
export const COUNT_STACKS_MOST = 1000;

/** The save's essence stacks (none made where it has none yet). */
export const essenceStacks = (save: Pick<Save, 'essences'>): readonly Item[] => save.essences ?? [];

/** How many essences of `base` the save holds. */
export function essenceCount(save: Pick<Save, 'essences'>, base: string): number {
  let n = 0;
  for (const stack of essenceStacks(save)) if (stack.base === base && isEssence(stack)) n += stackCount(stack);
  return n;
}

/**
 * `item`, an essence, into the save's count, in place (HOR-8315): onto its kind's stacks with room first, as a D2 pickup
 * joins a stack (items.ts fillStacks), what's left as a stack of its own, off every grid. False, and nothing done, for
 * an item that isn't an essence.
 */
export function intoCount(save: Pick<Save, 'essences'>, item: Item): boolean {
  if (!isEssence(item)) return false;
  const stacks = (save.essences ??= []);
  if (fillStacks(stacks, item) === 0) return true;
  delete item.at;
  // A stack past 99 (a refund's, forgeAnvil.ts giveEssences) is laid as stacks of 99 at most, each past the first a new
  // id (online, the action's own: saveActions.ts makingIds), the last keeping the item's.
  while (stackCount(item) > STACK_MOST) {
    stacks.push({ ...item, id: newId(), count: STACK_MOST });
    setCount(item, stackCount(item) - STACK_MOST);
  }
  stacks.push(item);
  return true;
}

/**
 * `n` essences of `base` taken off the save's count (HOR-8315), its first stacks first as the inventory's were, an
 * emptied stack gone. False, and nothing taken, with fewer than `n` held.
 */
export function spendFromCount(save: Pick<Save, 'essences'>, base: string, n: number): boolean {
  if (n <= 0) return true;
  if (essenceCount(save, base) < n) return false;
  let left = n;
  const stacks = save.essences!;
  for (let i = 0; i < stacks.length && left > 0; ) {
    const stack = stacks[i];
    if (stack.base !== base || !isEssence(stack)) {
      i++;
      continue;
    }
    const count = stackCount(stack);
    const take = Math.min(left, count);
    left -= take;
    if (take >= count) stacks.splice(i, 1);
    else {
      setCount(stack, count - take);
      i++;
    }
  }
  if (!stacks.length) delete save.essences;
  return true;
}

/** The stack of the count `id` names, or null. */
export const countStack = (save: Pick<Save, 'essences'>, id: string): Item | null => essenceStacks(save).find((stack) => stack.id === id) ?? null;

/** The count's stack `stack` taken out whole (Larzuk's Essence lifted off a stack of one): the list unset once empty. */
export function dropStack(save: Pick<Save, 'essences'>, stack: Item) {
  const stacks = save.essences;
  if (!stacks) return;
  const i = stacks.indexOf(stack);
  if (i >= 0) stacks.splice(i, 1);
  if (!stacks.length) delete save.essences;
}

/**
 * The count from a stored save or a code, as far as it makes sense (HOR-8315): each an essence as the item reader reads
 * it, never on a cell, each id once. What isn't an essence comes back in `strays` for the caller to keep elsewhere (the
 * shared stash), never lost; unset with none.
 */
export function readEssences(raw: unknown): { essences: Item[] | undefined; strays: Item[] } {
  const strays: Item[] = [];
  if (!Array.isArray(raw)) return { essences: undefined, strays };
  const out: Item[] = [];
  const seen = new Set<string>();
  for (const value of raw.slice(0, COUNT_STACKS_MOST)) {
    const item = readItem(value);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    delete item.at;
    if (isEssence(item)) out.push(item);
    else strays.push(item);
  }
  return { essences: out.length ? out : undefined, strays };
}

/**
 * Every essence stack on the save's grids (each hero's inventory and Charms window, every stash tab, the Uniques tab)
 * and in the hand moved into the count, once (HOR-8315, meta.ts upgradeSave at ESSENCE_COUNT_VERSION, and a code's
 * reader): each as it was, its id and count, appended in that order, so the server's migration and the device's make
 * the same count. How many stacks moved.
 */
export function moveEssencesIn(save: Save): number {
  let moved = 0;
  const take = (list: Item[] | undefined) => {
    if (!list) return;
    for (let i = 0; i < list.length; ) {
      const item = list[i];
      if (!isEssence(item)) {
        i++;
        continue;
      }
      list.splice(i, 1);
      delete item.at;
      (save.essences ??= []).push(item);
      moved++;
    }
  };
  for (const list of Object.values(save.inventoryByClass)) take(list);
  for (const list of Object.values(save.charmsByClass ?? {})) take(list);
  for (const list of Object.values(save.stashTabs)) take(list);
  take(save.uniques);
  if (save.cursor && isEssence(save.cursor.item)) {
    const { item } = save.cursor;
    delete save.cursor;
    delete item.at;
    (save.essences ??= []).push(item);
    moved++;
  }
  return moved;
}

/** One essence kind's count in the inventory's corner (HOR-8315, d2hud.ts inventoryKeys). */
export interface EssenceCount {
  base: EssenceBase;
  count: number;
  /** The kind as one stack of all its count, for its picture and its item box (none held: a stack of one, drawn dark). */
  item: Item;
  /** The count's first stack of the kind, which Larzuk's Essence is lifted off (its id), or null with none. */
  stack: Item | null;
  /** Its hover box: its D2 name, then its item box's lines (D2's Quantity, Larzuk's words and how it's used). */
  lines: HoverLine[];
}

/** The four essences' counts for the inventory panel (HOR-8315), in ESSENCE_KINDS' order. */
export function essenceRow(save: Pick<Save, 'essences'>): EssenceCount[] {
  return ESSENCE_KINDS.map((base) => {
    const count = essenceCount(save, base);
    const stack = essenceStacks(save).find((it) => it.base === base && isEssence(it)) ?? null;
    // A plain picture of the kind, never newId's: the screen draws no id from the run's own draws.
    const item: Item = { id: stack?.id ?? base, base, type: 'essence', rarity: 'normal', name: base, level: stack?.level ?? 1, mods: [], ...(count > 1 && { count }) };
    const lines: HoverLine[] = [{ text: base, color: 'white' }, ...describeItem(item, undefined, 1).lines.map((line): HoverLine => ({ text: line.text, color: 'white' }))];
    return { base, count, item, stack, lines };
  });
}
