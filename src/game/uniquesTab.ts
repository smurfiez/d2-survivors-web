// The stash's Uniques tab (HOR-846), as Path of Exile's Unique Collection tab: a place of its own for each of D2's
// uniques, one of each, every hero's, under categories by slot (helms, amulets... then each kind of weapon) with how
// much of each is kept, D2's set items (HOR-174) among them in their own slot's category. A collector keeps every
// unique and set item she finds without filling the shared tabs, and the dark places show what's still to find. The
// runewords (HOR-180) have a category of their own, the rune stone, after the weapons, and keep one of each runeword
// on each kind of base it comes on (HOR-6356): Spirit on a one-hand sword, on a two-hand sword and on a shield. Uber
// Tristram's Standard of Heroes has a place too, among the charms beside the Hellfire Torch and Annihilus (HOR-8678).
import { itemRanges, rangeKey, unparredPlaces } from './itemStats.ts';
import { rangesOf, runesOf, runewordBaseType, runewordBaseTypes, runewordList, setItemList, uniqueList, type Item, type RunewordBaseType, type UniqueInfo } from './items.ts';
import type { Save } from './meta.ts';
import { RARITY_WORDS } from './stashSearch.ts';
import { heldTempers } from '../leaderboard/forge.ts';

/** A category of the tab: its id (an item type, or a weapon's kind), its name, and its uniques in name order. */
export interface UniqueCategory {
  id: string;
  label: string;
  uniques: UniqueSlot[];
}

/** A unique's place on the tab: its category; a set item's (HOR-174) its rarity and set too, a runeword's its runes. */
export interface UniqueSlot extends UniqueInfo {
  category: string;
  rarity: 'unique' | 'set' | 'runeword';
  set?: string;
  /** A runeword's runes (HOR-180); its base is only its picture's, as it drops on any its types take. */
  runes?: readonly string[];
  /** The Standard of Heroes' place (HOR-8678): a quest item, so no base line, no unique row and no rolls. */
  quest?: true;
}

/**
 * The Standard of Heroes' place (HOR-8678): Uber Tristram's trophy (questItems.ts QUEST_ITEMS.standard, its name and
 * misc.txt code, which tests hold equal), among the charms beside the Hellfire Torch and Annihilus, the other two drops
 * of the ubers' chase. Without one, IN MY COLLECTION never named it and its copies piled up in the bag (a suggestion on
 * Discord, 26 Nov). Not imported: questItems.ts loads with
 * items.ts, and the tab's places are laid out as this module loads.
 */
export const STANDARD_SLOT: UniqueSlot = { name: 'Standard of Heroes', base: 'std', type: 'quest', lvl: 0, category: 'charm', rarity: 'unique', quest: true };

/**
 * The key a place and what lies on it go by: the name, a runeword's set apart (HOR-180), as D2 has a unique and a
 * runeword both called Crescent Moon.
 */
export const slotKey = (item: Pick<Item, 'rarity' | 'name'>) => (item.rarity === 'runeword' ? `runeword:${item.name}` : item.name);

/**
 * The key a kept copy goes by (HOR-6356): its place's (slotKey), and a runeword's kind of base too (items.ts
 * runewordBaseType), as the tab keeps one of a runeword on each: Dream on a helm and Dream on a shield are two, a
 * second Dream helm a twin. A base this version doesn't know is a kind of its own, so nothing on it is lost.
 */
export const keepKey = (item: Pick<Item, 'rarity' | 'name' | 'base'>) => (item.rarity === 'runeword' ? `${slotKey(item)}/${runewordBaseType(item.base) ?? item.base}` : slotKey(item));

/** A runeword's kinds of base as the tab names them (HOR-6356): the hover box over its pips, and its Bases count. */
export const BASE_TYPE_LABELS: Record<RunewordBaseType, string> = { 'one-hand': 'One-Hand Weapons', 'two-hand': 'Two-Hand Weapons', shield: 'Shields', head: 'Helms', body: 'Body Armor' };

/**
 * The categories in the order their buttons go: the armour and jewellery by D2's paper doll, head to foot, then the
 * weapons kind by kind. Any other kind of unique a later D2 table adds goes last, under its own id.
 */
const CATEGORIES: readonly [id: string, label: string][] = [
  ['head', 'Helms'],
  ['amulet', 'Amulets'],
  ['body', 'Body Armor'],
  ['shield', 'Shields'],
  ['gloves', 'Gloves'],
  ['belt', 'Belts'],
  ['boots', 'Boots'],
  ['ring', 'Rings'],
  ['axe', 'Axes'],
  ['sword', 'Swords'],
  ['mace', 'Maces'],
  ['scepter', 'Scepters'],
  ['dagger', 'Daggers'],
  ['throwing', 'Throwing Weapons'],
  ['javelin', 'Javelins'],
  ['spear', 'Spears'],
  ['polearm', 'Polearms'],
  ['bow', 'Bows'],
  ['crossbow', 'Crossbows'],
  ['staff', 'Staves'],
  ['wand', 'Wands'],
  ['orb', 'Orbs'],
  ['claw', 'Katars'],
  // HOR-1367: Gheed's Fortune; the ubers' Annihilus and Hellfire Torch, the Standard of Heroes beside them (HOR-8678),
  // and D2R's six Sunder Charms (HOR-9458).
  ['charm', 'Charms'],
  // HOR-180: every runeword together, whatever it's made on.
  ['runeword', 'Runewords'],
];

/** A unique's name to sort by, as Path of Exile's tab sorts: alphabetical, "The" set aside. */
const sortName = (name: string) => name.replace(/^The /, '');

function categorise(): UniqueCategory[] {
  const kindOf = (u: UniqueInfo) => u.kind ?? u.type;
  const found = new Map<string, UniqueSlot[]>();
  const add = (slot: UniqueSlot) => found.set(slot.category, [...(found.get(slot.category) ?? []), slot]);
  for (const u of uniqueList()) add({ ...u, category: kindOf(u), rarity: 'unique' });
  // A set item in its slot's category, as a helm is a helm whichever set it's of (HOR-174, the user's call).
  for (const s of setItemList()) add({ ...s, category: kindOf(s), rarity: 'set' });
  for (const r of runewordList()) add({ ...r, category: 'runeword', rarity: 'runeword' });
  add(STANDARD_SLOT);
  for (const slots of found.values()) slots.sort((a, b) => sortName(a.name).localeCompare(sortName(b.name)));
  const known = CATEGORIES.filter(([id]) => found.has(id));
  const rest = [...found.keys()].filter((id) => !CATEGORIES.some(([known]) => known === id)).map((id) => [id, id] as const);
  return [...known, ...rest].map(([id, label]) => ({ id, label, uniques: found.get(id)! }));
}

/** The tab's categories, each with its uniques. */
export const UNIQUE_CATEGORIES: readonly UniqueCategory[] = categorise();
/** Every unique's place, category by category. */
export const UNIQUE_SLOTS: readonly UniqueSlot[] = UNIQUE_CATEGORIES.flatMap((c) => c.uniques);

const BY_KEY = new Map(UNIQUE_SLOTS.map((s) => [slotKey(s), s]));

/**
 * The place `item` goes in: one of D2's uniques or set items, its name on its own base, a runeword on any base, or
 * the Standard of Heroes (HOR-8678); null for anything else (Wirt's Leg too).
 */
export function uniqueSlot(item: Pick<Item, 'rarity' | 'name' | 'base'>): UniqueSlot | null {
  if (item.rarity !== 'unique' && item.rarity !== 'set' && item.rarity !== 'runeword') return null;
  const slot = BY_KEY.get(slotKey(item));
  return slot && slot.rarity === item.rarity && (item.rarity === 'runeword' || slot.base === item.base) ? slot : null;
}

/**
 * What lies on the tab, by its place's key (slotKey): one copy for a unique or a set item, and a runeword's one on each
 * kind of base (HOR-6356), in the order its kinds go (items.ts runewordBaseTypes).
 */
export function uniquesKept(save: Pick<Save, 'uniques'>): Map<string, Item[]> {
  const kept = new Map<string, Item[]>();
  for (const item of save.uniques ?? []) kept.set(slotKey(item), [...(kept.get(slotKey(item)) ?? []), item]);
  for (const copies of kept.values()) if (copies.length > 1) copies.sort((a, b) => baseOrder(a) - baseOrder(b));
  return kept;
}

/** Where a runeword's copy goes among its others (HOR-6356): its kind of base's place in its kinds, an unknown one last. */
function baseOrder(item: Item) {
  const at = runewordBaseTypes(item.name).indexOf(runewordBaseType(item.base)!);
  return at < 0 ? Infinity : at;
}

/**
 * How many copies the tab can keep at most (HOR-6356): a place for each unique and set item, and one for each of a
 * runeword's kinds of base, five at most (items.ts RunewordBaseType). What a save's tab may hold before it's refused.
 */
export const MOST_KEPT = UNIQUE_SLOTS.length + 4 * UNIQUE_SLOTS.filter((s) => s.rarity === 'runeword').length;

/** Whether `kept` (uniquesKept's) holds a copy of `item`, a runeword's on its kind of base (HOR-6356). */
export function keptOn(kept: ReadonlyMap<string, readonly Item[]>, item: Pick<Item, 'rarity' | 'name' | 'base'>) {
  return !!kept.get(slotKey(item))?.some((other) => keepKey(other) === keepKey(item));
}

/** The runewords' Bases count as the tab writes it (HOR-6356), beside their count of runewords. */
export const basesLine = ({ have, total }: { have: number; total: number }) => `Bases ${have} / ${total}`;

/** The runewords' Bases count (HOR-6356): the copies kept on their kinds of base, of every kind they all come on. */
export function runewordBases(kept: ReadonlyMap<string, readonly Item[]>) {
  const runewords = UNIQUE_SLOTS.filter((s) => s.rarity === 'runeword');
  const have = runewords.reduce((sum, s) => sum + (kept.get(slotKey(s))?.length ?? 0), 0);
  const total = runewords.reduce((sum, s) => sum + runewordBaseTypes(s.name).length, 0);
  return { have, total: Math.max(total, have) };
}

/** Whether `item` lies on the tab. */
export function isKept(save: Save, item: Item) {
  return !!save.uniques?.includes(item);
}

/**
 * `item` into its place on the tab: null once it lies there. Nothing changes for anything but one of D2's uniques and
 * set items (false), nor for a twin of one already kept ('taken'): the tab never swaps (HOR-3135).
 */
export function keepUnique(save: Save, item: Item): null | false | 'taken' {
  if (!uniqueSlot(item)) return false;
  if (save.uniques?.some((other) => keepKey(other) === keepKey(item))) return 'taken';
  delete item.at;
  (save.uniques ??= []).push(item);
  return null;
}

/** `item` off the tab; false if it wasn't there. */
export function takeUnique(save: Save, item: Item) {
  const kept = save.uniques;
  const i = kept?.indexOf(item) ?? -1;
  if (!kept || i < 0) return false;
  kept.splice(i, 1);
  if (kept.length === 0) delete save.uniques;
  return true;
}

/**
 * Whether one of `item`'s name already lies on the tab (HOR-3090), a runeword's on its kind of base (HOR-6356): the
 * LOOT FILTER's IN MY COLLECTION hides or sells only such a twin (lootFilter.ts lootAction, HOR-3143). False for
 * anything the tab doesn't keep, Wirt's Leg too, and for a runeword on a kind of base it keeps none on.
 */
export function keptOne(save: Pick<Save, 'uniques'>, item: Pick<Item, 'rarity' | 'name' | 'base'>) {
  return !!keptCopy(save, item);
}

/**
 * The copy of `item`'s name lying on the tab, a runeword's on its kind of base (HOR-6356): the one its twin is measured
 * against (HOR-3326, HOR-3339); null if none.
 */
export function keptCopy(save: Pick<Save, 'uniques'>, item: Pick<Item, 'rarity' | 'name' | 'base'>): Item | null {
  return (uniqueSlot(item) && save.uniques?.find((other) => keepKey(other) === keepKey(item))) || null;
}

/**
 * Whether `item` rolls higher than `kept`, a copy of its name, on one of its ranged stats (HOR-3339): one its unique's
 * or set item's row rolls in a range (itemStats.ts itemRanges), or an armour's defense. Or on what itemRanges leaves
 * out but differs from copy to copy (HOR-4639): a proc's or charge's level, which the item level gives where the row
 * has none (itemStats.ts procLevel), and a func-17 line with no par, rolled between its min and max (unparredPlaces:
 * Fortitude's life a level). A twin with none of these never does, but an ethereal runeword over a plain copy whose
 * rolls tie (HOR-8199). The LOOT FILTER's BETTER ONLY picks up such a twin and sells the rest.
 */
export function rollsBetter(item: Pick<Item, 'name' | 'rarity' | 'stats' | 'defense' | 'forge' | 'ethereal'>, kept: Pick<Item, 'stats' | 'defense' | 'forge' | 'ethereal'>) {
  // Charsi's Forge first (HOR-6256): an upgraded copy, then one with more tempers, is the better one, whatever it
  // rolled, so the tab and BETTER ONLY never take a plain twin over a forged copy.
  const [up, keptUp] = [item.forge?.up ?? 0, kept.forge?.up ?? 0];
  if (up !== keptUp) return up > keptUp;
  const [mine, theirs] = [heldTempers(item.forge), heldTempers(kept.forge)];
  if (mine !== theirs) return mine > theirs;
  if (rollsHigher(item, kept)) return true;
  // Rolls that tie (HOR-8199): an ethereal runeword is the better one, its base's damage or defense half again with no
  // durability to lose here. Only a runeword differs in it: a unique's is its name's (isEthereal). The kept copy is
  // weighed on the twin's row, as a twin is of its name.
  return !!item.ethereal && !kept.ethereal && !rollsHigher({ ...kept, name: item.name, rarity: item.rarity }, item);
}

/** rollsBetter's roll compare alone: whether `item` rolls higher than `kept` on one of its ranged stats. */
function rollsHigher(item: Pick<Item, 'name' | 'rarity' | 'stats' | 'defense'>, kept: Pick<Item, 'stats' | 'defense'>) {
  const rolled = (of: Pick<Item, 'stats'>, key: string) => (of.stats ?? []).filter((s) => rangeKey(s.stat, s.param) === key).reduce((sum, s) => sum + s.value, 0);
  for (const key of itemRanges(item.name, rangesOf(item)).keys()) if (rolled(item, key) > rolled(kept, key)) return true;
  for (const s of item.stats ?? []) {
    const theirs = s.level !== undefined ? kept.stats?.find((k) => k.stat === s.stat && k.param === s.param && k.level !== undefined) : undefined;
    if (theirs && s.level! > theirs.level!) return true;
  }
  // By place in the rolled stats, the row's own first: a runeword's runes after them don't move them.
  for (const { index, stat } of unparredPlaces(rangesOf(item), item.name)) {
    const [mine, theirs] = [item.stats?.[index], kept.stats?.[index]];
    if (mine?.stat === stat && theirs?.stat === stat && mine.value > theirs.value) return true;
  }
  return item.defense !== undefined && kept.defense !== undefined && item.defense > kept.defense;
}

/** A runeword's rune slot (items.ts runeSlot), from its base's type: a weapon's, a shield's, or a helm's. */
function runewordSlot(type: Item['type']): 'weapon' | 'shield' | 'helm' {
  return type === 'weapon' ? 'weapon' : type === 'shield' ? 'shield' : 'helm';
}

/**
 * How near `item`'s variable rolls sit to the top of their ranges, 0..100, or null when it has none: every stat
 * itemRanges gives a unique, set item or runeword (a runeword's runes' own on its base's slot, as the item box reads
 * it), its rolled value summed as the box sums it and clamped to its range, averaged across those stats. Reads only
 * the item and the static tables, so it is deterministic. Fixed lines, procs, charges, per-level lines
 * (unparredPlaces) and an armour's defense are not ranges and are left out; a range no rolled stat matches is skipped.
 */
export function rollPerfection(item: Pick<Item, 'name' | 'rarity' | 'stats' | 'type'>): number | null {
  const ranges = item.rarity === 'runeword'
    ? itemRanges(item.name, rangesOf(item), runesOf(item) ?? [], runewordSlot(item.type))
    : itemRanges(item.name, rangesOf(item));
  if (ranges.size === 0) return null;
  let sum = 0;
  let count = 0;
  for (const [key, [min, max]] of ranges) {
    const stats = (item.stats ?? []).filter((s) => rangeKey(s.stat, s.param) === key);
    if (stats.length === 0) continue;
    const value = stats.reduce((total, s) => total + s.value, 0);
    sum += Math.min(1, Math.max(0, (value - min) / (max - min)));
    count++;
  }
  return count === 0 ? null : Math.round((sum / count) * 100);
}

/**
 * Whether `item` is an ethereal drop worth keeping over the plain copy its collection place (keepKey) holds: the
 * tab keeps one of each, so an ethereal twin of a plain kept one is an upgrade (HOR-8199). False when the place is
 * empty or already holds an ethereal copy.
 */
export function isEthUpgrade(save: Pick<Save, 'uniques'>, item: Pick<Item, 'rarity' | 'name' | 'base' | 'ethereal'>): boolean {
  const kept = keptCopy(save, item);
  return !!item.ethereal && !!kept && !kept.ethereal;
}

/** The class an item's class-skills line names (item_addclassskills' param, charstats.txt's order); undefined if none. */
const classRolled = (of: Pick<Item, 'stats'>) => of.stats?.find((s) => s.stat === 'item_addclassskills')?.param;

/** Whether `item` is a twin of a copy on the tab that rolls higher than it (rollsBetter): the tab swaps it in. */
export function betterTwin(save: Pick<Save, 'uniques'>, item: Item) {
  const kept = keptCopy(save, item);
  return !!kept && rollsBetter(item, kept);
}

/** Of two copies of one name, whether `item` is the one to keep over `other`: higher on a ranged stat and lower on none. */
const outrolls = (item: Item, other: Item) => rollsBetter(item, other) && !rollsBetter(other, item);

/**
 * Whether the LOOT FILTER's BETTER ONLY picks up `item`, a twin of a copy on the tab: one that rolls higher on a stat
 * and lower on none (outrolls, HOR-7120: higher on any one had kept twins 90% worse, "totally worthless"; the owner's
 * call, 8 Nov), or one whose random class's skills (randclassskill, the Hellfire Torch's) were rolled for another class than the kept
 * copy's (HOR-7038): another hero's charm, never a worse twin, whatever its other lines rolled. The tab's swap still
 * weighs rolls alone, so a Torch of another class is never said to be a better one.
 */
export function keepsTwin(save: Pick<Save, 'uniques'>, item: Item) {
  const kept = keptCopy(save, item);
  if (!kept) return false;
  const [cls, keptCls] = [classRolled(item), classRolled(kept)];
  return (cls !== undefined && keptCls !== undefined && cls !== keptCls) || outrolls(item, kept);
}

/**
 * The best copy of each name in `items` that `take` lets through, by its key (keepKey: a runeword's by its kind of base
 * too, HOR-6356): the first found, unless a later one outrolls it.
 */
function bestByPlace(items: readonly Item[], take: (item: Item) => boolean): Map<string, Item> {
  const best = new Map<string, Item>();
  for (const item of items) {
    if (!take(item)) continue;
    const key = keepKey(item);
    const had = best.get(key);
    if (!had || outrolls(item, had)) best.set(key, item);
  }
  return best;
}

/**
 * Whether Charsi's Forge left its work on `item` (HOR-8400): tempers held, or an upgrade. Collect leaves such a copy
 * where it lies: a player's tempered Mara's Kaleidoscope went into the tab in place of the fresh one set apart, out of
 * the inventory with its tempers (the owner, 21 Nov: "tempers shouldn't be lost"). A copy never upgraded whose
 * tempers a bricked Hellforge or a Clean took off holds nothing to lose (`hf` alone), and goes in as any.
 */
export const forged = (item: Pick<Item, 'forge'>) => heldTempers(item.forge) > 0 || (item.forge?.up ?? 0) > 0;

/**
 * What the stash's Collect button (HOR-3896) would put on the tab from `items`: every unique, set item and runeword
 * whose place is free, in the order found, but a copy the Forge worked on (`forged`, HOR-8400), which stays where it
 * lies: put in by hand, it keeps its tempers on the tab. Of two copies of one name the better (higher on a ranged stat,
 * lower on none), the first found where neither is.
 */
export function toCollect(save: Save, items: readonly Item[]): Item[] {
  return [...bestByPlace(items, (item) => placeFree(save, item) && !forged(item)).values()];
}

/**
 * The stash's Collect button (HOR-3896): what `toCollect` finds in `lists` (the hero's inventory alone since HOR-8407,
 * so a copy set apart on a stash tab stays out of the tab), off its list and into its place on the tab, whichever tab
 * is open; a twin left behind stays where it lay,
 * as does a copy the Forge worked on (HOR-8400). It never swaps the copy the tab keeps.
 * Each goes onto the tab first and off its list only once it lies there (HOR-7713), so one the tab turned away stays
 * where it lay rather than nowhere. What went in.
 */
export function collectAll(save: Save, lists: readonly Item[][]): Item[] {
  const went: Item[] = [];
  for (const item of toCollect(save, lists.flat())) {
    const list = lists.find((l) => l.includes(item));
    if (!list) continue;
    if (keepUnique(save, item) !== null) continue;
    list.splice(list.indexOf(item), 1);
    went.push(item);
  }
  return went;
}

/**
 * The twins in `items` that roll better than the copy the tab keeps (betterTwin), the best of each name, by its key
 * (keepKey, HOR-3896): the tab's kept card offers to swap one in, a runeword's on the copy of its kind of base.
 */
export function betterTwins(save: Pick<Save, 'uniques'>, items: readonly Item[]): Map<string, Item> {
  return bestByPlace(items, (item) => !save.uniques?.includes(item) && betterTwin(save, item));
}

/**
 * `twin` swapped for the copy the tab keeps (HOR-3896, HOR-3828), when it rolls better (betterTwin): it goes into the
 * kept one's place, and the kept one, off the tab, is returned for the caller to put where the twin lay. Null, and
 * nothing changes, for anything else: the tab never swaps a twin that isn't better (HOR-3135).
 */
export function swapTwin(save: Save, twin: Item): Item | null {
  const kept = keptCopy(save, twin);
  if (!kept || !rollsBetter(twin, kept)) return null;
  const uniques = save.uniques!;
  delete twin.at;
  uniques[uniques.indexOf(kept)] = twin;
  return kept;
}

/** The stash's Collect button (HOR-3896): what its box says, and what it says having put `count` in. */
export const COLLECT_BUTTON = 'Put every missing one from your inventory in your collection';
export const NOTHING_TO_COLLECT = 'Nothing to put in your collection';
export const collectLine = (count: number) => (count === 0 ? NOTHING_TO_COLLECT : count === 1 ? '1 item to put in' : `${count} items to put in`);
/**
 * What a finger's first tap on the Collect button adds under its box (HOR-4615): the tap shows the box, and only a
 * second puts them in. A tap that put them in at once read on phones as the shared tabs emptied. None with nothing to
 * put in, where a tap only says so.
 */
export const collectTapAgain = (count: number) => (count > 0 ? 'Tap again to put them in' : undefined);
export const collectedLine = (count: number) => (count === 1 ? '1 item put in your collection' : `${count} items put in your collection`);

/**
 * A better twin swapped in (HOR-3896): the kept one put in the cell the twin left (a kept card's Swap, Ctrl-click), or
 * into the hand (the twin put down on the list), where a swap read as lost before (HOR-3135).
 */
export const SWAPPED_IN_PLACE = 'Swapped: the old one lies where the new one was';
export const SWAPPED_TO_HAND = 'Swapped: the old one is in your hand';

/** The item box's line on a unique or a set item whose place is empty (HOR-3143), in purple (collectionTone). */
export const NOT_IN_COLLECTION = 'Not in your collection';
/**
 * The item box's line on a twin of one kept on the tab (HOR-3143), in grey. Not "In your collection", which heads the
 * kept copy's box beside it (KEPT_COPY): on a phone the two stack, and read alike they couldn't be told apart (HOR-3896).
 */
export const IN_COLLECTION = 'You have kept one already';
/** The heading over the kept copy's box beside a twin's (HOR-3326, itemCompare.ts collectionToCompare). */
export const KEPT_COPY = 'In your collection';

/**
 * The line under a unique's or a set item's name and base in its box (HOR-3143): whether the tab keeps one of its name,
 * read from the save's tab, every hero's. None on what the tab doesn't keep (Wirt's Leg too), nor on the copy lying
 * on the tab itself.
 */
export function collectionLine(save: Pick<Save, 'uniques'>, item: Item): { text: string; kept: boolean } | null {
  if (!uniqueSlot(item) || save.uniques?.includes(item)) return null;
  const kept = keptOne(save, item);
  return { text: kept ? IN_COLLECTION : NOT_IN_COLLECTION, kept };
}

/**
 * How an item box draws collectionLine's line, and a runeword's empty base cell (character.ts baseRow): "Not in your
 * collection" in D2's purple, which no item box uses, where it was a set item's green and read as a set bonus (HOR-5904);
 * not D2's crafted orange, a tempered line's (HOR-6256). The kept twin's in grey. `className` for the page's boxes
 * (style.css), `color` for the canvas's.
 */
export function collectionTone(line: { kept: boolean }): { className: 'inert' | 'collect'; color: 'grey' | 'purple' } {
  return line.kept ? { className: 'inert', color: 'grey' } : { className: 'collect', color: 'purple' };
}

/**
 * Whether the tab lacks `item`, a unique or a set item whose place is empty (HOR-3143): its name on the floor bears
 * the marker (pickups.ts markFloor).
 */
export function lacks(save: Pick<Save, 'uniques'>, item: Pick<Item, 'rarity' | 'name' | 'base'>) {
  return !!uniqueSlot(item) && !keptOne(save, item);
}

/** Whether `item`'s place on the tab is free: a runeword's on its kind of base (HOR-6356). */
export function placeFree(save: Save, item: Item) {
  return !!uniqueSlot(item) && !save.uniques?.some((other) => keepKey(other) === keepKey(item));
}

/** The category `item`'s place is in, or null for anything the tab doesn't keep. */
export function categoryOf(item: Pick<Item, 'rarity' | 'name' | 'base'>): string | null {
  return uniqueSlot(item)?.category ?? null;
}

/**
 * The search box's hint (HOR-3362): a set's name finds every piece of it, from every category, and only those, head
 * to foot then the weapon, kept and missing alike. "Search uniques" said nothing of sets, and a player asked for a set
 * sorting the search already gave.
 */
export const UNIQUES_SEARCH_HINT = 'Search by name or set';

/**
 * Whether `slot` answers a search (`words`, as typed): each word in its name, its base or a set item's set, in English
 * or as the player reads them (`shown`, the language's names), or for a kept one in any line of its box (`box`,
 * stashSearch.ts itemText, HOR-3642), as the stash's other tabs search (HOR-3188): "barbarian" finds the kept uniques
 * with Barbarian skills, "+1 skill" those with a skill level. A missing one's box shows only its name, so only that.
 * Its rarity's words too (stashSearch.ts RARITY_WORDS, HOR-3896): "set" finds every set item, kept or missing.
 */
export function matches(slot: UniqueSlot, words: string, shown: (slot: UniqueSlot) => string[] = () => [], box = '') {
  const text = [slot.name, slot.base, slot.set ?? '', ...shown(slot), ...RARITY_WORDS[slot.rarity], box].join(' ').toLowerCase();
  return words
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}
