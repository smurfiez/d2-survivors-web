// Charsi's Forge on the game's items (HOR-6256, docs/design/2026-11-03-tempering.md): the lines a temper can raise on an
// item and the item with its tempers on. The rules are the leaderboard's (leaderboard/forge.ts), so the game and the
// service read an item's lines alike. An item keeps its lines as rolled, so its own roll still matches (rollMatches),
// and its tempers in `Item.forge`, as its jewels sit in `socketed`.
import { hasItemStats, statMods, type ItemStat } from './itemStats.ts';
import type { Item, Mod } from './items.ts';
import { capLineCount, FORGEABLE, heldTempers, joinedLines, temperCap, temperLineCount, temperLines, temperMost, temperedList, temperedLists, trimmedTempers, type ForgeState, type TemperLine } from '../leaderboard/forge.ts';

/** Items the Forge takes: worn gear of every rarity, never a charm, a jewel, an essence or a quest item (the owner, 4 Nov). */
export function forgeable(item: Pick<Item, 'type'>): boolean {
  return FORGEABLE(item.type);
}

/**
 * The item's mods as a temper reads them, in the order the leaderboard's record packs them (pack.ts), so the game and
 * the service key a line alike: a unique's, set item's or runeword's automagic and StaffMods alone (the rest of its mods
 * are its D2 stats', its lines, or the base's own); every other item's mods, the base's own among them, never tempered.
 */
function modLines(item: Pick<Item, 'mods' | 'stats'>): Mod[] {
  return item.stats ? item.mods.filter((mod) => mod.auto || mod.staff) : item.mods;
}

/**
 * The lines a temper can raise on the item, its D2 stats' first, then its mods'. None on what the Forge doesn't take. A
 * crafted item's read with its recipe (HOR-9414: four lines of one resistance each are four lines); a runeword's
 * automagic its box sums into a D2 stat line is that line's (HOR-9415, leaderboard/forge.ts joinedLines). `before` reads
 * them as every build before HOR-9414 and HOR-9415 did, four alike side by side one line and a runeword's automagic a
 * line of its own, for the caps the item was tempered and doubled at then: an item is one or the other, never both.
 */
export function itemTemperLines(item: Item, before = false): TemperLine[] {
  if (!forgeable(item)) return [];
  if (before) return [...(item.stats ? temperLines(item.stats, true) : []), ...temperLines(modLines(item), false)];
  return joinedLines(item.stats, modLines(item), itemRecipe(item));
}

/** A crafted item's recipe keys (Item.craft), which a whole of its D2 stats reads (leaderboard/forge.ts temperLines). */
const itemRecipe = (item: Pick<Item, 'craft'>) => item.craft?.lines.map(([key]) => key);

/**
 * The lines the item's cap counts (leaderboard/forge.ts capLineCount): its temper lines, and on a crafted item its socket
 * line and Cannot Be Frozen too (HOR-9024, the owner, 3 Dec: "Yes, count them"). Every count of an item's cap reads it:
 * the anvil, its box, the save's try, the trim and the online server's check.
 */
export function itemCapLines(item: Item, before = false): number {
  return capLineCount(itemTemperLines(item, before), item.rarity, itemRecipe(item), item.stats?.map((s) => s.stat));
}

/** How many tempers the item holds. */
export const itemTempers = (item: Pick<Item, 'forge'>) => heldTempers(item.forge);

/** The most tempers the item holds as it stands (HOR-7782's cap, doubled by a god tier): its box's "Tempered (3/6)". */
export const itemTemperMost = (item: Item) => temperMost(item.forge, itemCapLines(item), itemCapLines(item, true));

/**
 * The item's god tier marked on its Forge state (`g`, HOR-9015), in place, once, as a save from before it loads (meta.ts
 * upgradeSave, GOD_TIER_VERSION): Hellforged and holding more than the cap its temper lines alone give (temperLineCount),
 * the one every god tier before HOR-9024 was made at (a crafted item's socket line and Cannot Be Frozen raised it since),
 * which only a doubling passes, as the save's lines were read then (itemTemperLines' `before`: HOR-9414, HOR-9415). One
 * made since holds twice its own cap, past that too. A brick holds no more than its cap;
 * a god tier Cleaned before the mark holds none and reads as one: the save can't tell. Whether it marked it.
 */
export function markGodTier(item: Item): boolean {
  const forge = item.forge;
  if (!forge?.hf || forge.g || !forgeable(item)) return false;
  // Its lines as the save was made, before HOR-9414 too: a crafted item doubled at a cap of 4 (2 lines then, 5 now) holds 8.
  if (heldTempers(forge) <= temperCap(temperLineCount(itemTemperLines(item, true)))) return false;
  item.forge = { ...forge, g: 1 };
  return true;
}

/**
 * The item's Hellforge opened again where it doubled and was Cleaned before HOR-9247 (the owner, 8 Dec: "Items players
 * already Cleaned would reopen too"), in place, once, as a save from before it loads (meta.ts upgradeSave,
 * HELLFORGE_CLEAN_VERSION): Clean kept the doubling's mark (`g`) until then, so such an item holds the mark and no
 * doubling. Its Forge state becomes what a Clean leaves now (leaderboard/forge.ts cleaned): the Hellforge's marks off,
 * the tempers put back on since and its upgrade as they are. One that still holds its doubling keeps its mark: more than
 * its cap, or exactly twice the cap its temper lines alone give, the one a crafted item doubled at before HOR-9024 (which
 * may be no more than its cap now, markGodTier). A Cleaned crafted item tempered back to exactly that many reads the
 * same and stays closed: the save can't tell, and a Clean opens it. Whether it opened it.
 */
export function reopenCleaned(item: Item): boolean {
  const forge = item.forge;
  if (!forge?.g || !forgeable(item)) return false;
  const held = heldTempers(forge);
  // Its caps as the save was made too, before HOR-9414 (itemCapLines(item, true)): no more than today's, so a doubling
  // made at one may hold no more than today's cap (8 on a crafted item of 2 lines then, 5 now).
  if (held > temperCap(itemCapLines(item, true))) return false;
  if (held > 0 && [itemTemperLines(item), itemTemperLines(item, true)].some((lines) => held === 2 * temperCap(temperLineCount(lines)))) return false;
  const { hf: _hf, g: _g, ...rest } = forge;
  takeForge(item, rest);
  return true;
}

/**
 * The item with its tempers on, a copy (the item itself with none): its D2 stats and mods raised. A unique's, set item's
 * or runeword's mods are its D2 stats' again (statMods), beside the base's own and its automagic and StaffMods.
 */
export function temperedItem(item: Item): Item {
  if (!itemTempers(item)) return item;
  const forge: ForgeState | undefined = item.forge;
  if (!item.stats) return { ...item, mods: temperedList(item.mods, false, forge) };
  // Its mods are its D2 stats' again, which only the tables say: without them, its mods as they were.
  if (!hasItemStats()) return item;
  // A D2 stat line its automagic sums into raises both (HOR-9415).
  const { stats, mods } = temperedLists<ItemStat, Mod>(item.stats, modLines(item), forge, itemRecipe(item));
  const base = item.mods.filter((mod) => mod.implicit && !mod.auto && !mod.staff);
  return { ...item, stats, mods: [...base, ...mods, ...statMods(stats)] };
}

/** `item` with a Forge state on it, in place (a try's, or the old service's: forgeSend.ts): none kept when it's empty. */
export function takeForge(item: Item, forge: ForgeState) {
  if (Object.keys(forge).length) item.forge = forge;
  else delete item.forge;
}

/** The most essences an item may be owed back (items.ts readItem's MAX_OWED): far past any trim's. */
const MOST_OWED = 100_000;

/**
 * `item` brought to its own cap (HOR-7782, leaderboard/forge.ts trimmedTempers), in place, once, as a save from before
 * it loads (meta.ts upgradeSave, SAVE_VERSION 19): its tempers trimmed, each line its share, and what the trimmed ones
 * cost on average owed back on it (Item.forgeOwed), which the camp pays into the hero's inventory, then her stash, as it
 * opens (Game.ts syncForge). The essences it was owed. None on an item at its cap or under it.
 */
export function trimItemForge(item: Item): number {
  if (!item.forge || !forgeable(item)) return 0;
  const trimmed = trimmedTempers(item.forge, itemCapLines(item), itemCapLines(item, true));
  if (!trimmed) return 0;
  takeForge(item, trimmed.forge);
  delete item.forgeLast;
  if (trimmed.refund > 0) item.forgeOwed = Math.min((item.forgeOwed ?? 0) + trimmed.refund, MOST_OWED);
  return trimmed.refund;
}
