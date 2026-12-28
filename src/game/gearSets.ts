// Gear sets (HOR-8608): each hero keeps up to three sets of the gear she wears, saved by the items' ids, and one press
// puts a set on. A player of several heroes moved every item by hand through the stash each time another hero played;
// a set does those moves at once. D2 has none (its two weapon sets, I and II, are the nearest), so the set only does
// what the hand can: it moves items the save holds, and changes no rule of what a hero wears.
//
// - **What a set holds:** the ten worn slots, the weapon set put away (weaponSwap.ts) and which of I and II is on, and the
//   charms in her Charms window: every place her gear counts from. Never an item itself, only its id, so a set is plain
//   data the server stores as the game does, and a set can never name an item into being.
// - **Wearing one** finds each of its items where a hand could take it from for her: what she wears, her inventory, her
//   personal tab and the shared ones, the Uniques tab, and what another hero wears (worn, put away or in her Charms
//   window), which that hero no longer wears. Another hero's inventory and personal tab are hers alone, as by hand. An
//   item not found (sold, lost with a Hardcore death, on a hireling) or that no longer fits its slot is skipped.
// - **What she wore** and the set doesn't hold goes where Collect would put it, the Uniques tab, then her personal tab,
//   the shared tabs in order, and her inventory. With no room for it anywhere the set is refused whole.
// - **Saving one** reads what she wears from the save, never from the screen: a set saved with nothing on is cleared.
//
// Both are save actions (saveActions.ts saveGearSet, wearGearSet), so the server runs the same steps on its save.
import { SAVE_CLASSES } from './classes/trees.ts';
import type { ClassName } from './classes/kit.ts';
import { TOUCH } from './config.ts';
import { CHARMS, INVENTORY, lift, put, roomFor, SHARED_TABS, STASH } from './itemGrid.ts';
import { CARRY_ONE, isCharm, type EquipSlot, type Item } from './items.ts';
import type { Equipped, Save } from './meta.ts';
import { heroDoll } from './paperDoll.ts';
import { forged, keepUnique, placeFree, takeUnique } from './uniquesTab.ts';
import { activeSet, setSets, SET_SLOTS, type SetNumber, type SetSlot, type WeaponSets } from './weaponSwap.ts';

/** The sets each hero keeps. */
export const GEAR_SETS = 3;

const CLASS_LIST = SAVE_CLASSES;
const SLOTS: readonly EquipSlot[] = ['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'ring2', 'belt', 'boots'];
/** An item's save id as the game makes them (actionCheck.ts ITEM_ID). */
const ITEM_ID = /^[A-Za-z0-9._:-]{1,40}$/;
/** The most charms a Charms window holds: 20 Small Charms. */
const CHARMS_MOST = CHARMS.columns * CHARMS.rows;

/**
 * One gear set: the ids of what she wore in each slot, of the weapon set put away and which set was on (`active`, set II
 * only), and of the charms in her Charms window.
 */
export interface GearSet {
  worn: Partial<Record<EquipSlot, string>>;
  away?: Partial<Record<SetSlot, string>>;
  active?: 2;
  charms?: string[];
}

/** `cls`'s sets, by place (0 to GEAR_SETS - 1): null where none is saved. */
export function gearSetsOf(save: Pick<Save, 'gearSets'>, cls: ClassName): (GearSet | null)[] {
  const sets = save.gearSets?.[cls] ?? [];
  return Array.from({ length: GEAR_SETS }, (_, i) => sets[i] ?? null);
}

/** How many items set `set` names. */
export const setSize = (set: GearSet) => Object.keys(set.worn).length + Object.keys(set.away ?? {}).length + (set.charms?.length ?? 0);

/**
 * The sets a stored save holds, as far as they make sense: a known class's, at most GEAR_SETS, each slot's id one the
 * game makes, an id named once. What doesn't is dropped, never the save.
 */
export function readGearSets(raw: unknown): Save['gearSets'] {
  if (!isRecord(raw)) return undefined;
  const read: NonNullable<Save['gearSets']> = {};
  for (const cls of CLASS_LIST) {
    const list = raw[cls];
    if (!Array.isArray(list)) continue;
    const sets = list.slice(0, GEAR_SETS).map(readSet);
    while (sets.length && !sets[sets.length - 1]) sets.pop();
    if (sets.length) read[cls] = sets;
  }
  return Object.keys(read).length ? read : undefined;
}

function readSet(raw: unknown): GearSet | null {
  if (!isRecord(raw) || !isRecord(raw.worn)) return null;
  const seen = new Set<string>();
  const take = (v: unknown): v is string => typeof v === 'string' && ITEM_ID.test(v) && !seen.has(v) && !!seen.add(v);
  const set: GearSet = { worn: {} };
  for (const slot of SLOTS) if (take(raw.worn[slot])) set.worn[slot] = raw.worn[slot] as string;
  if (isRecord(raw.away)) {
    const away: GearSet['away'] = {};
    for (const slot of SET_SLOTS) if (take(raw.away[slot])) away[slot] = raw.away[slot] as string;
    if (Object.keys(away).length) set.away = away;
  }
  if (raw.active === 2) set.active = 2;
  if (Array.isArray(raw.charms)) {
    const charms = raw.charms.slice(0, CHARMS_MOST).filter(take);
    if (charms.length) set.charms = charms;
  }
  return setSize(set) ? set : null;
}

/**
 * What `cls` wears now as set `index`: her worn slots, her weapon set put away and which is on, her Charms window. With
 * nothing on, the set is cleared. 'saved' or 'cleared'; the caller writes the save.
 */
export function saveGearSet(save: Save, cls: ClassName, index: number): 'saved' | 'cleared' {
  const worn = save.equippedByClass[cls] ?? {};
  const set: GearSet = { worn: {} };
  for (const slot of SLOTS) if (worn[slot]) set.worn[slot] = worn[slot]!.id;
  const putAway = save.weaponSets?.[cls];
  const away: GearSet['away'] = {};
  for (const slot of SET_SLOTS) if (putAway?.[slot]) away[slot] = putAway[slot]!.id;
  if (Object.keys(away).length) set.away = away;
  if (activeSet(save, cls) === 2) set.active = 2;
  const charms = (save.charmsByClass?.[cls] ?? []).map((item) => item.id);
  if (charms.length) set.charms = charms;
  const sets = gearSetsOf(save, cls);
  const saved = setSize(set) > 0;
  sets[index] = saved ? set : null;
  while (sets.length && !sets[sets.length - 1]) sets.pop();
  const rest = { ...save.gearSets };
  delete rest[cls];
  const all = sets.length ? { ...rest, [cls]: sets } : rest;
  if (Object.keys(all).length) save.gearSets = all;
  else delete save.gearSets;
  return saved ? 'saved' : 'cleared';
}

/** Where an item a set names lies: one of `cls`'s places, a grid's list, the Uniques tab, or another hero's. */
type Spot =
  | { at: 'worn'; cls: ClassName; slot: EquipSlot }
  | { at: 'away'; cls: ClassName; slot: SetSlot }
  | { at: 'charms'; cls: ClassName }
  | { at: 'grid'; list: Item[] }
  | { at: 'uniques' };

/** What a set put on did, for the screen to say. */
export interface SetWorn {
  /** Items that came on, or moved between her own slots. */
  moved: number;
  /** Items she wore that went to the stash or her inventory. */
  off: number;
  /** Items the set names that weren't found where she reaches, or no longer fit their slot. */
  missing: number;
  /** The other heroes it took gear from. */
  from: ClassName[];
}

/**
 * Set `index` on `cls` (HOR-8608): each of its items from where it lies, what she wore and it doesn't hold put away.
 * 'nothing' with no set there; 'ambiguous' where an id names two items (an edited save), before anything moves;
 * 'same' when she wears it already; 'tabRoom' when what comes off finds no room, after some has moved: the caller
 * runs it over a snapshot (saveActions.ts GUARDED). The caller writes the save.
 */
export function wearGearSet(save: Save, cls: ClassName, index: number): SetWorn | 'nothing' | 'ambiguous' | 'same' | 'tabRoom' {
  const set = gearSetsOf(save, cls)[index];
  if (!set) return 'nothing';
  const doll = heroDoll(cls);
  const places = spots(save, cls);
  /** The one item of id `id` where she reaches, its spot; null for none, 'two' for an id named twice. */
  const find = (id: string): { item: Item; spot: Spot } | null | 'two' => {
    const found = places.filter((p) => p.item.id === id);
    return found.length > 1 ? 'two' : (found[0] ?? null);
  };
  // Every item found first, nothing moved yet: an id named twice refuses the set whole.
  const want: { item: Item; spot: Spot; to: Spot }[] = [];
  let missing = 0;
  const wanted = (id: string, to: Spot, fits: (item: Item) => boolean): boolean => {
    const found = find(id);
    if (found === 'two') return false;
    if (!found || !fits(found.item)) missing++;
    else want.push({ ...found, to });
    return true;
  };
  for (const slot of SLOTS) {
    const id = set.worn[slot];
    if (id && !wanted(id, { at: 'worn', cls, slot }, (item) => doll.fits(item, slot))) return 'ambiguous';
  }
  for (const slot of SET_SLOTS) {
    const id = set.away?.[slot];
    if (id && !wanted(id, { at: 'away', cls, slot }, (item) => doll.fits(item, slot))) return 'ambiguous';
  }
  for (const id of set.charms ?? []) if (!wanted(id, { at: 'charms', cls }, isCharm)) return 'ambiguous';
  const active: SetNumber = set.active ?? 1;
  const taken = new Set(want.map((w) => w.item));
  const mine = places.filter((p) => 'cls' in p.spot && p.spot.cls === cls);
  const off = mine.filter((p) => !taken.has(p.item));
  const stays = (w: (typeof want)[number]) => samePlace(w.spot, w.to);
  if (!off.length && want.every(stays) && activeSet(save, cls) === active) return missing ? { moved: 0, off: 0, missing, from: [] } : 'same';
  // Off where each lies: her own slots and sets, what the set takes from anywhere else. Her charms the set keeps stay
  // on their cells.
  const from = new Set<ClassName>();
  for (const { item, spot } of [...off, ...want.filter((w) => !(w.spot.at === 'charms' && w.to.at === 'charms' && w.spot.cls === cls))]) {
    takeOff(save, item, spot);
    if ('cls' in spot && spot.cls !== cls) from.add(spot.cls);
  }
  // On: the worn slots, the set put away with which is on, the charms each on a free cell of her window.
  const worn: Equipped = (save.equippedByClass[cls] ??= {});
  const away: Partial<Record<SetSlot, Item>> = {};
  const charms = gridOf(save, 'charms', cls);
  const left: Item[] = [...off.map((p) => p.item)];
  for (const { item, to, spot } of want) {
    delete item.at;
    if (to.at === 'worn') worn[to.slot] = item;
    else if (to.at === 'away') away[to.slot] = item;
    else if (spot.at === 'charms' && spot.cls === cls) continue;
    else {
      const cell = roomFor(charms, item, CHARMS);
      if (cell && !charmTaken(charms, item)) put(charms, item, cell);
      else {
        left.push(item);
        missing++;
      }
    }
  }
  const sets: WeaponSets = { active, ...away };
  setSets(save, cls, sets);
  // What she wore, put away: where Collect would put it, else the first room in her stash, then her inventory.
  for (const item of left) if (!stow(save, cls, item)) return 'tabRoom';
  return { moved: want.filter((w) => !stays(w)).length, off: off.length, missing, from: [...from] };
}

/** Every place `cls`'s set may take an item from, each item with its spot. */
function spots(save: Save, cls: ClassName): { item: Item; spot: Spot }[] {
  const out: { item: Item; spot: Spot }[] = [];
  for (const hero of CLASS_LIST) {
    const worn = save.equippedByClass[hero] ?? {};
    for (const slot of SLOTS) if (worn[slot]) out.push({ item: worn[slot]!, spot: { at: 'worn', cls: hero, slot } });
    const away = save.weaponSets?.[hero];
    for (const slot of SET_SLOTS) if (away?.[slot]) out.push({ item: away[slot]!, spot: { at: 'away', cls: hero, slot } });
    for (const item of save.charmsByClass?.[hero] ?? []) out.push({ item, spot: { at: 'charms', cls: hero } });
  }
  const grid = (list: Item[] | undefined) => {
    for (const item of list ?? []) out.push({ item, spot: { at: 'grid', list: list! } });
  };
  grid(save.inventoryByClass[cls]);
  grid(save.stashTabs[cls]);
  for (const tab of SHARED_TABS) grid(save.stashTabs[tab]);
  for (const item of save.uniques ?? []) out.push({ item, spot: { at: 'uniques' } });
  return out;
}

/** Whether an item at `spot` is already where `to` would put it. */
function samePlace(spot: Spot, to: Spot): boolean {
  if (spot.at !== to.at || !('cls' in spot) || !('cls' in to) || spot.cls !== to.cls) return false;
  return !('slot' in spot) || !('slot' in to) || spot.slot === to.slot;
}

/** `item` taken off `spot`. */
function takeOff(save: Save, item: Item, spot: Spot) {
  if (spot.at === 'worn') delete save.equippedByClass[spot.cls]?.[spot.slot];
  else if (spot.at === 'away') {
    const sets = save.weaponSets?.[spot.cls];
    if (sets) {
      const { [spot.slot]: _, ...rest } = sets;
      setSets(save, spot.cls, rest as WeaponSets);
    }
  } else if (spot.at === 'charms') lift(save.charmsByClass?.[spot.cls] ?? [], item);
  else if (spot.at === 'grid') lift(spot.list, item);
  else takeUnique(save, item);
}

/** A second of a carry-one charm (Gheed's Fortune, the Torch, Annihilus) beside `item` in the window: meta.ts charmRefusal's rule. */
function charmTaken(charms: readonly Item[], item: Item) {
  return item.rarity === 'unique' && CARRY_ONE.has(item.name) && charms.some((other) => other !== item && other.rarity === 'unique' && other.name === item.name);
}

/** `cls`'s grid `grid`, made where the save has none yet. */
function gridOf(save: Save, grid: 'charms' | 'inventory' | 'personal' | (typeof SHARED_TABS)[number], cls: ClassName): Item[] {
  if (grid === 'charms') return ((save.charmsByClass ??= {})[cls] ??= []);
  if (grid === 'inventory') return (save.inventoryByClass[cls] ??= []);
  return (save.stashTabs[grid === 'personal' ? cls : grid] ??= []);
}

/** `item`, come off, onto the Uniques tab where Collect would put it, else the first free cell of her stash, then her inventory. */
function stow(save: Save, cls: ClassName, item: Item): boolean {
  if (placeFree(save, item) && !forged(item) && keepUnique(save, item) === null) return true;
  for (const grid of ['personal', ...SHARED_TABS] as const) {
    const list = gridOf(save, grid, cls);
    const cell = roomFor(list, item, STASH);
    if (cell) {
      put(list, item, cell);
      return true;
    }
  }
  const bag = gridOf(save, 'inventory', cls);
  const cell = roomFor(bag, item, INVENTORY);
  if (!cell) return false;
  put(bag, item, cell);
  return true;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// ——— The stash's set buttons' words (character.ts, d2hud.ts) and what a press says (Game.ts gearActions) ———

/** A set's name, by its number (1 to GEAR_SETS). */
export const gearSetName = (n: number) => `Gear set ${n}`;
/** How many items a saved set names. */
export const gearSetCount = (n: number) => (n === 1 ? '1 item' : `${n} items`);
/** A saved set's button: a click wears it, a right-click (a finger's hold) saves what she wears over it. */
export const GEAR_SET_WEAR = TOUCH ? 'Tap again to wear it' : 'Click to wear it';
export const GEAR_SET_KEEP = TOUCH ? 'Hold to save what you wear in it' : 'Right-click to save what you wear in it';
/** An empty set's button: a click saves what she wears in it. */
export const GEAR_SET_EMPTY = 'Empty';
export const GEAR_SET_FILL = TOUCH ? 'Tap again to save what you wear in it' : 'Click to save what you wear in it';
/** A set refused for want of room for what comes off. */
export const GEAR_SET_NO_ROOM = 'No room in your stash for what comes off';

/**
 * What a press of set `n` says: its first line on the character screen, the rest as notes. `name` gives a class's name
 * for the heroes it took gear from.
 */
export function gearSetLines(n: number, did: { saved: 'saved' | 'cleared' } | SetWorn | 'same', name: (cls: ClassName) => string): string[] {
  if (did === 'same') return [`You already wear gear set ${n}`];
  if ('saved' in did) return [did.saved === 'saved' ? `Gear set ${n} saved` : `Gear set ${n} cleared`];
  const missing = did.missing === 0 ? [] : [did.missing === 1 ? '1 item of the set was not found' : `${did.missing} items of the set were not found`];
  return [`Gear set ${n} on`, ...missing, ...did.from.map((cls) => `Taken from your ${name(cls)}`)];
}
