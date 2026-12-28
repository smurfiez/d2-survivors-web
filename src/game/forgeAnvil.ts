// Charsi's anvil on the save (HOR-6256): the item on it, found by its id where it lies (it never leaves its place), the
// Burning Essences of Terror a hero pays with, counted and spent from the save's count (HOR-8315, essences.ts), and
// what each of her services costs on an item.
import { gearOf, type MercType } from './hire.ts';
import { makeEssence, TERROR_ESSENCE, type Item } from './items.ts';
import { essenceCount, essenceStacks, intoCount, spendFromCount } from './essences.ts';
import { STASH_TABS } from './itemGrid.ts';
import { gridItems, type Save } from './meta.ts';
import type { ClassName } from './classes/kit.ts';
import { mercOwner } from './mercGear.ts';
import type { GearOwner } from './paperDoll.ts';
import { SET_SLOTS } from './weaponSwap.ts';
import { CLEAN_COST, HELLFORGE_COST, TEMPER_COST, UNDO_COST, upgradeCost, type ForgeAct } from '../leaderboard/forge.ts';

/** Where the anvil's item lies: worn by the hero or her mercenary, whose gear takes its stats on as it changes, or in a grid. */
export type AnvilPlace = 'hero' | 'merc' | 'grid';

/** An item the anvil finds: where it lies, and for a mercenary's, whose doll wears it (mercGear.ts mercOwner). */
export interface AnvilFind {
  item: Item;
  place: AnvilPlace;
  owner?: GearOwner;
}

/**
 * Every item of `id` hero `cls` reaches, in the order the anvil looks: her gear, her set put away, her mercenaries', her
 * inventory, the stash, the Uniques tab. One, but for an edited or imported save (the online Forge refuses two,
 * saveActions.ts).
 */
export function anvilItems(save: Save, cls: ClassName, id: string): AnvilFind[] {
  const out: AnvilFind[] = [];
  for (const item of Object.values(save.equippedByClass[cls] ?? {})) if (item?.id === id) out.push({ item, place: 'hero' });
  const sets = save.weaponSets?.[cls];
  for (const slot of SET_SLOTS) {
    const item = sets?.[slot];
    if (item?.id === id) out.push({ item, place: 'grid' });
  }
  for (const [type, record] of Object.entries(save.mercs?.[cls]?.hired ?? {})) {
    for (const item of gearOf(record)) if (item.id === id) out.push({ item, place: 'merc', owner: mercOwner(type as MercType) });
  }
  for (const grid of ['inventory', ...STASH_TABS] as const) for (const item of gridItems(save, cls, grid)) if (item.id === id) out.push({ item, place: 'grid' });
  for (const item of save.uniques ?? []) if (item.id === id) out.push({ item, place: 'grid' });
  return out;
}

/** The item of `id` hero `cls` reaches, and where: her gear, her set put away, her mercenaries', her inventory, the stash. */
export function anvilItem(save: Save, cls: ClassName, id: string): AnvilFind | null {
  return anvilItems(save, cls, id)[0] ?? null;
}

/** Each service's price in Burning Essences of Terror but Upgrade's, which goes by the base (forgePrice). */
const FORGE_COSTS: Record<Exclude<ForgeAct, 'upgrade'>, number> = { temper: TEMPER_COST, undo: UNDO_COST, clean: CLEAN_COST, hellforge: HELLFORGE_COST };

/** What `act` costs on `item`: Upgrade's by the base it goes to (3 to exceptional, 6 to elite), null where it has none. */
export function forgePrice(item: Pick<Item, 'base' | 'forge' | 'rarity'>, act: ForgeAct): number | null {
  return act === 'upgrade' ? upgradeCost(item.base, item.forge, item.rarity) : FORGE_COSTS[act];
}

/**
 * Whether the Forge sync looks an item up for HOR-6743's refund: a magic one the Forge ever touched (its record may owe
 * essences back, whether it still shows tempers, missed every try, was cleaned, or was reset by an older game's look:
 * every try leaves it a head), and any with essences or a claim waiting.
 */
export const refundDue = (item: Item) => (item.rarity === 'magic' && !!item.forge) || !!item.forgeOwed || !!item.forgeClaim;

/**
 * Hero `cls`'s inventory, stash and Uniques tab items the Forge sync settles though they're not worn (Game.ts
 * syncForge): refundDue. The Uniques tab since HOR-7782, whose trim owes a tempered unique kept there its essences.
 */
export function storedForgeItems(save: Save, cls: ClassName): Item[] {
  return [...(['inventory', ...STASH_TABS] as const).flatMap((grid) => gridItems(save, cls, grid)), ...(save.uniques ?? [])].filter(refundDue);
}

/** Hero `cls`'s weapon set put away (weaponSwap.ts), what of it the Forge may have touched (Game.ts syncForge). */
export const awayItems = (save: Save, cls: ClassName): Item[] => SET_SLOTS.map((slot) => save.weaponSets?.[cls]?.[slot]).filter((item): item is Item => !!item);

/**
 * Hero `cls`'s items that may owe her essences back (Item.forgeOwed: HOR-6743's refund, HOR-7782's trim), each once:
 * what she wears, her set put away, her mercenaries' gear, and her inventory's, stash's and Uniques tab's that owe.
 */
export function owedItems(save: Save, cls: ClassName): Item[] {
  const worn = Object.values(save.equippedByClass[cls] ?? {}).filter((item): item is Item => !!item);
  const mercs = Object.values(save.mercs?.[cls]?.hired ?? {}).flatMap((record) => gearOf(record));
  return [...new Set([...worn, ...awayItems(save, cls), ...mercs, ...storedForgeItems(save, cls)])].filter((item) => !!item.forgeOwed);
}

/**
 * `n` Burning Essences of Terror back into the save's count (HOR-8315, essences.ts intoCount; HOR-6743's refunds,
 * HOR-7782's: none waits on an item she may sell), onto its stacks first. The count always has room: 0, none left over.
 * A new stack's id is the action's own online (saveActions.ts makingIds). `cls` and `stash` are the callers' as before.
 */
export function giveEssences(save: Save, _cls: ClassName, n: number, _stash = false): number {
  if (n <= 0) return 0;
  const like = essenceStacks(save).find((it) => it.base === TERROR_ESSENCE);
  intoCount(save, makeEssence(like?.level ?? 1, n, TERROR_ESSENCE));
  return 0;
}

/**
 * The essences hero `cls`'s items owe her (owedItems) paid into the save's count (HOR-8315), each item's whole, none
 * left owed on it: how many were paid. Offline the camp's (Game.ts syncForge), online a save action's
 * (saveActions.ts `forgeRefund`), so the server's save is the record and pays each once.
 */
export function payOwed(save: Save, cls: ClassName): number {
  let paid = 0;
  for (const item of owedItems(save, cls)) {
    const due = item.forgeOwed!;
    const left = giveEssences(save, cls, due, true);
    if (left) item.forgeOwed = left;
    else delete item.forgeOwed;
    paid += due - left;
  }
  return paid;
}

/** How many Burning Essences of Terror the save has to pay with (HOR-8315: its count, every hero's). */
export function essencesOf(save: Save, _cls: ClassName): number {
  return essenceCount(save, TERROR_ESSENCE);
}

/**
 * `n` of them spent from the save's count (HOR-8315), an emptied stack taken away; what puts them back exactly as they
 * were (a try the service never made gives them back, Game.ts forgeTry), or null, nothing spent, short of `n`.
 */
export function spendEssences(save: Save, cls: ClassName, n: number): (() => void) | null {
  if (essencesOf(save, cls) < n) return null;
  const before = (save.essences ?? []).map((stack) => ({ stack, count: stack.count }));
  if (!spendFromCount(save, TERROR_ESSENCE, n)) return null;
  return () => {
    for (const { stack, count } of before) stack.count = count;
    save.essences = before.map(({ stack }) => stack);
  };
}
