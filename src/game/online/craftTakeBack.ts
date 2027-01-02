// A crafted item handed over before its run was proven, taken back off the server's save once its replay refuses the
// run (HOR-8811; the owner, 30 Nov: "can we just hand the item and validate it later? if runs comes "dirty" we can
// reject item later"). Charsi's Collect gives it as soon as the run ended won and isn't refused (online/src/account.ts
// craftProven); a refusal takes it back from wherever it lies (online/src/replays.ts applyCraftTakes), and gives it back
// once the run is cleared. Pure: each works on a copy of the save.
import type { ClassName } from '../classes/kit.ts';
import { INVENTORY, STASH, STASH_TABS, stashTabAccepts, stow } from '../itemGrid.ts';
import type { Item } from '../items.ts';
import { gridItems, soldOff, type Save } from '../meta.ts';
import { itemsOf } from './runPatch.ts';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isItem = (v: unknown): v is Item => isRecord(v) && typeof v.id === 'string' && typeof v.base === 'string' && Array.isArray(v.mods);

/** Where hero `cls` takes an item: her inventory, then her personal stash tab, then the shared tabs (craftClaim's order). */
const BUY_BACK = "Charsi's Buy Back";

function stowFor(save: Save, cls: ClassName, item: Item): boolean {
  if (stow(gridItems(save, cls, 'inventory'), [item], INVENTORY)) return true;
  return STASH_TABS.some((tab) => stashTabAccepts(tab, item) && stow(gridItems(save, cls, tab), [item], STASH));
}

/**
 * Item `id` (hero `cls`'s crafted item) taken off a copy of `save`, wherever it lies: a hero's inventory, a stash tab,
 * the Uniques tab, a Charms window, worn by a hero or her mercenary, a weapon set put away, the hand, Charsi's Buy Back
 * page. Tempered, upgraded or socketed it keeps its id. The jewels socketed in it are the player's own: each goes to
 * hero `cls`'s inventory, else her stash, where there's room; those with none stay in it. `item`: what was taken (its
 * jewels that found room taken out), null where it was nowhere (salvaged, or sold off the Buy Back page); `where`: the
 * places it was found; `jewels`: how many came out of it; `soldBy`: the hero who sold it where it lay on the Buy Back
 * page and nowhere else (HOR-9278: it was sold and its gold paid, so `giveCraftedItemBack` returns it to that page and
 * never to her bags, where it would sell again), else null.
 */
export function takeCraftedItem(save: Save, cls: ClassName, id: string): { save: Save; item: Record<string, unknown> | null; where: string[]; jewels: number; soldBy: ClassName | null } {
  const out = copy(save);
  const where: string[] = [];
  let found: Item | null = null;
  let soldBy: ClassName | null = null;
  const take = (item: Item, place: string) => {
    found ??= item;
    where.push(place);
  };
  if (out.cursor && isItem(out.cursor.item) && out.cursor.item.id === id) {
    take(out.cursor.item, 'the hand');
    delete out.cursor;
  }
  if (out.sold?.length) {
    const kept = out.sold.filter((entry) => !(isItem(entry.item) && entry.item.id === id));
    if (kept.length < out.sold.length) {
      const entry = out.sold.find((entry) => entry.item.id === id)!;
      take(entry.item, BUY_BACK);
      soldBy = entry.cls;
      if (kept.length) out.sold = kept;
      else delete out.sold;
    }
  }
  // Anywhere else a player's item lies: in a list it's spliced out, in a slot the slot is emptied. The craft records
  // hold its id alone; the shops' wares are never hers.
  const walk = (holder: unknown, path: string) => {
    if (Array.isArray(holder)) {
      for (let i = holder.length - 1; i >= 0; i--) {
        const value: unknown = holder[i];
        if (isItem(value) && value.id === id) {
          take(value, path);
          holder.splice(i, 1);
        } else walk(value, path);
      }
    } else if (isRecord(holder)) {
      for (const [key, value] of Object.entries(holder)) {
        if (isItem(value) && value.id === id) {
          take(value, `${path}.${key}`);
          delete holder[key];
        } else walk(value, `${path}.${key}`);
      }
    }
  };
  const rest = out as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(rest)) if (!['crafts', 'cursor', 'sold', 'stockByClass', 'gambleByClass', 'akaraByClass'].includes(key)) walk(value, key);
  if (!found) return { save: out, item: null, where, jewels: 0, soldBy: null };
  const item = found as Item;
  // Its jewels back to her where there's room, the first first.
  let jewels = 0;
  const left: Item[] = [];
  for (const jewel of item.socketed ?? []) {
    if (stowFor(out, cls, jewel)) jewels++;
    else left.push(jewel);
  }
  const taken = copy(item) as Item;
  if (left.length) taken.socketed = copy(left);
  else delete taken.socketed;
  // A copy lying elsewhere too was never sold: it goes back as any other.
  return { save: out, item: taken as unknown as Record<string, unknown>, where, jewels, soldBy: where.every((place) => place === BUY_BACK) ? soldBy : null };
}

/**
 * The item `takeCraftedItem` took, given back on a copy of `save` once its run is cleared: into hero `cls`'s inventory,
 * else her stash. `placed` false where neither had room (tried again once the save changes). One the save holds already
 * is never made twice. `soldBy` (what `takeCraftedItem` said): one taken off Charsi's Buy Back goes back onto it, newest
 * first as a sale puts it, with no gold either way (HOR-9278: it was sold and paid for, and back in her bags it sold
 * again for 2010); a full page drops its oldest, as any sale does, so it's always placed.
 */
export function giveCraftedItemBack(save: Save, cls: ClassName, item: Record<string, unknown>, soldBy?: string | null): { save: Save; placed: boolean } {
  const out = copy(save);
  if (typeof item.id !== 'string' || itemsOf(out).has(item.id)) return { save: out, placed: true };
  const back = copy(item) as unknown as Item;
  delete back.at;
  if (soldBy) {
    soldOff(out, soldBy as ClassName, back);
    return { save: out, placed: true };
  }
  return stowFor(out, cls, back) ? { save: out, placed: true } : { save: save, placed: false };
}
