// The online server's check of an item (HOR-7090): what the batch's check (serverRules.itemFault, online/src/runs.ts)
// and the board record (boardRecord.ts) hold every item a hero holds or wears to. The game's own item check, the one
// its item box's red "Not legit" line says (saveCheck.ts itemFault: a mod its base can't roll, a value past its range,
// too many affixes, a unique, set item or runeword outside its row, numbers its seed doesn't roll, sockets and jewels),
// the leaderboard's rolls (rolls.ts rollProblem), and its Forge state as only the Forge's tries reach it (forgeFault).
// tests/onlineItemCheck.test.ts holds every kind of item the server makes to it: none is flagged.
import { itemCapLines, itemTemperLines } from '../forge.ts';
import { bossEssences, bossPicks, DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE, isEssence, isWirtsLeg, readItem, STACK_MOST, TERROR_ESSENCE, thiefEssences, type Item } from '../items.ts';
import { isCodex, isQuestItem } from '../questItems.ts';
import { PIT, pitEssences } from '../pit.ts';
import { itemTables } from '../itemStats.ts';
import { craftDropsMost } from '../craftRun.ts';
import { itemFault } from '../saveCheck.ts';
import { heldTempers, lineOwner, temperCap, temperLineCount, temperRefused, upgradeCost } from '../../leaderboard/forge.ts';
import { packItem } from '../../leaderboard/pack.ts';
import { rollProblem } from '../../leaderboard/rolls.ts';
import { stableJson } from '../../../online/src/saveHash.ts';

/**
 * Why an item's Forge state is none the Forge's tries reach (leaderboard/forge.ts forgeTry), or null: a temper on a magic
 * item (Temper refuses one, HOR-6743), more than its own cap (HOR-7782, temperCap: 2 a line it counts, at most 10; a
 * crafted item's socket line and Cannot Be Frozen count, HOR-9024, itemCapLines) but
 * for a god tier's (its cap doubled, today's or the one before HOR-9024, HOR-9015: the Hellforge takes an item at its cap exactly, as Temper
 * stops there; each line its share, which a save from before HOR-7782 trimmed to it may hold uneven), a temper on a
 * line no temper raises, or an upgrade past its base's chain or on a rarity Upgrade refuses. Online alone: an offline
 * save may hold tempers from before the caps, which its migration trims (meta.ts upgradeSave); an online save the same.
 */
export function forgeFault(item: Item): string | null {
  const forge = item.forge;
  if (!forge) return null;
  const held = heldTempers(forge);
  if (held && temperRefused(item.rarity)) return 'tempers on a magic item';
  const found = itemTemperLines(item);
  const cap = temperCap(itemCapLines(item));
  // A god tier holds twice its cap: today's, or the one its temper lines alone gave before HOR-9024 counted a crafted
  // item's socket line and Cannot Be Frozen (HOR-9015: such a one held 8 against a new cap of 6, and was refused). Or
  // either one as read before HOR-9414, when a crafted item's four single resistances side by side were one line: one
  // doubled then holds 12 against a new cap of 10.
  const before = itemTemperLines(item, true);
  const oldCap = temperCap(itemCapLines(item, true));
  const caps = [cap, temperCap(temperLineCount(found)), oldCap, temperCap(temperLineCount(before))];
  const god = !!(forge.hf || forge.g) && caps.some((c) => held === 2 * c);
  // Or as many as the cap before HOR-9415 gave, which counted a runeword's automagic apart from the D2 stat line its
  // box sums it into: one tempered to it then holds more than its cap now, and keeps them.
  if (held > Math.max(cap, oldCap) && !god) return `${held} tempers, past what the Forge gives`;
  // A temper on a part of a line (one of a whole's four, a rune's part of a summed line: HOR-8275; a runeword's
  // automagic its D2 stat line holds: HOR-9415) is on that line.
  const lines = new Set(found.map((line) => line.key));
  for (const key of Object.keys(forge.t ?? {})) if (!lines.has(lineOwner(found, key))) return `a temper on ${key}, a line no temper raises`;
  for (let up = 0; up < (forge.up ?? 0); up++) if (upgradeCost(item.base, { up }, item.rarity) === null) return 'an upgrade the Forge has none of';
  return null;
}

/**
 * Why an item's stack size (`count`) is none the game holds (HOR-7484), or null: an essence's or the Horadric Codex's
 * alone, from 2 to STACK_MOST (items.ts setCount writes none for one). The game's reader caps a count past it rather than
 * refusing it, and a stack of a million passed as one item.
 */
export function countFault(raw: unknown): string | null {
  const item = (raw ?? {}) as Record<string, unknown>;
  const count = item.count;
  if (count === undefined) return null;
  const stackable = isEssence(item as Pick<Item, 'type'>) || isCodex(item as Pick<Item, 'type' | 'base'>);
  return stackable && Number.isInteger(count) && (count as number) >= 2 && (count as number) <= STACK_MOST ? null : 'count';
}

/**
 * The highest price level (Item.level) an item made now has (HOR-7484): Terror's top (items.ts priceLevel, TERROR_PRICE_TOP:
 * 905), past Hell's at item level 99 (119), with room. The reader caps a level at a million, and an item of level 1e9
 * sold for two billion gold.
 */
export const NEW_ITEM_LEVEL_MOST = 1000;

/** Why `raw` (an item as an online save holds it) is none the game makes, in a few words, or null. */
export function onlineItemFault(raw: unknown): string | null {
  if (countFault(raw)) return 'a stack the game never holds';
  const packed = packItem(JSON.parse(JSON.stringify(raw ?? null)));
  if (!packed) return 'not an item';
  const rolls = rollProblem(packed, itemTables());
  if (rolls) return rolls;
  const item = readItem(JSON.parse(JSON.stringify(raw)));
  if (!item) return 'an item the game no longer reads';
  const fault = itemFault(item);
  if (fault) return `${fault.fault}: ${fault.why}`;
  return forgeFault(item);
}

/**
 * The fields of an item a run may change in its batches (HOR-7090): where it lies (`at`), and a stack's size (`count`,
 * an essence's or the Horadric Codex's alone: one picked up joins the stack, items.ts fillStacks). Nothing else of an item changes in a run:
 * the game has no durability, charges on the item (a run's spent charges are its saved run's, resume.ts), identifying
 * or a quiver's arrows; its sockets, jewels, Forge state and price come from the camp's save actions, which the server
 * applies itself, never from a batch.
 */
const MOVED = ['at', 'count'] as const;

/** An item without the fields a run may change. */
const whatItIs = (raw: unknown) => {
  const { at: _at, count: _count, ...rest } = (raw ?? {}) as Record<string, unknown>;
  return stableJson(rest);
};

/**
 * Why `after` isn't `before` as a run leaves it (HOR-7090), or null: the same item, moved or (an essence) its stack
 * grown or spent, or as the game's reader reads `before` (items.ts readItem: an item from an older build brought up to
 * this one's, as the page reads the server's save), moved too. Anything else is an edited item. Its fields that differ
 * come back in a few words.
 */
export function itemChangeFault(before: unknown, after: unknown): string | null {
  const now = (after ?? {}) as Record<string, unknown>;
  if (countFault(now)) return 'count';
  const is = whatItIs(after);
  if (is === whatItIs(before)) return null;
  const read = readItem(JSON.parse(JSON.stringify(before ?? null)));
  if (read && is === whatItIs(read)) return null;
  const was = (read ?? before ?? {}) as Record<string, unknown>;
  const fields = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => !(MOVED as readonly string[]).includes(k) && stableJson({ k: was[k] }) !== stableJson({ k: now[k] }));
  return fields.sort().join(', ') || 'its fields';
}


/**
 * Why an item a run's batch brought (a new id) is none a run makes, or null (HOR-7484): a stack the game never holds,
 * or a level no drop has (NEW_ITEM_LEVEL_MOST), or an essence's name on another type (HOR-8171: the Forge pays with any
 * item of its essence's name, forgeAnvil.ts essenceStacks, where the run's bound counts essences alone; the game makes
 * every one as an essence, items.ts makeEssence). Such a batch is refused: the game's own reader caps the first two, so
 * nothing honest holds one.
 */
export function addedItemFault(raw: unknown): string | null {
  if (countFault(raw)) return 'count';
  const { base, type } = (raw ?? {}) as { base?: unknown; type?: unknown };
  if ((base === ESSENCE || base === TERROR_ESSENCE || base === HATRED_ESSENCE || base === DESTRUCTION_ESSENCE) && type !== 'essence') return 'type';
  // A crafted item (HOR-8111) is the account object's to make, from the proven run's picks (saveActions.ts craftClaim):
  // never a batch's.
  if ((raw as { rarity?: unknown } | null)?.rarity === 'crafted') return 'crafted';
  const level = ((raw ?? {}) as { level?: unknown }).level;
  if (typeof level !== 'number' || !Number.isFinite(level) || level < 0 || level > NEW_ITEM_LEVEL_MOST) return 'level';
  return null;
}

/** The treasure thieves a Normal, Nightmare or Hell ticket can meet at most: a run's one roll, a difficulty each (HOR-8313). */
const THIEF_DIFFICULTIES = 3;

/**
 * The most essences of each kind a run can have found (HOR-8171), the batches' guard before any replay (runs.ts): on
 * 17 Nov a beta run claimed a Burning Essence stack of 99 where its replay made 2, and spent it at the Forge before the
 * replay judged it. Generous by design, as it must never refuse an honest run. Their one source is each act's boss in
 * a Terror tier (combat.ts, an act boss's drop; the Cow tier's King in his place; HOR-8179 took away the stray one
 * beside any drop): Burning Essences of Terror, bossEssences(tier) always (items.ts: one more every ESSENCE_TIERS
 * tiers), one more in Acts III and IV (pickups.ts actBossEssences) and one more at Larzuk's Essence's chance
 * (pickups.ts dropTerrorEssences), so bossEssences(tier) + 2 an act; and one Larzuk's Essence at its chance (pickups.ts
 * dropEssence), and a Pit boss one more from PIT_STRAY_TIER (pit.ts pitEssences). A run's `acts` hold one boss each at most. `tier`: the run's Terror tier, its ticket's (a tier run plays
 * that one alone); null for a run outside Terror (its ticket names no tier). Kinds the game has no drop of aren't named:
 * a run finds none. `minutes` counts only for a build before the Pit's run (`strays`, strayEssencesMost): the drops' share went with HOR-8179.
 *
 * The treasure thief caught pays Burning Essences too (HOR-8313, items.ts thiefEssences), and he never runs in a Terror
 * tier: so a run outside Terror finds his alone. A run of The Siege (`siegeTier`, the deepest tier its clock can have
 * reached: siegeCheck.ts siegeMostTier) meets one behind a red portal at most an act, each at most that tier's; a
 * Normal, Nightmare or Hell run (`tier` null) one a difficulty at most, the three a ticket can play past each Baal.
 */
export function essencesMost(tier: number | null, acts: number, minutes: number, kind?: string, siegeTier?: number | null, strays = false): Record<string, number> {
  // The Pit's switch off (HOR-8852, pit.ts PIT): a tier drops its stray essence beside any drop again and meets the
  // treasure thief, and The Siege's act bosses drop a tier's essences at the tier its clock has reached, strays too.
  const loot = !PIT.on;
  if (typeof siegeTier === 'number') {
    if (!loot) return { [TERROR_ESSENCE]: Math.max(1, acts) * thiefEssences(siegeTier) };
    // One boss more than its acts: the Moo Moo Farm's King behind a red portal pays as an act boss.
    const bosses = Math.max(1, acts) + 1;
    return {
      [TERROR_ESSENCE]: bosses * (bossEssences(siegeTier) + 2 + thiefEssences(siegeTier)) + strayEssencesMost(minutes),
      [ESSENCE]: bosses + 2,
    };
  }
  if (tier === null) return { [TERROR_ESSENCE]: THIEF_DIFFICULTIES * thiefEssences(null) };
  // Tools of the Trade's run (HOR-8111) drops its own and Larzuk's Essence on its kills, never a Burning Essence.
  if (kind === 'craft') return craftEssencesMost();
  const bosses = Math.max(1, acts);
  return {
    [TERROR_ESSENCE]: bosses * (bossEssences(Math.max(0, tier)) + 2 + pitEssences(tier)) + (strays || loot ? strayEssencesMost(minutes) : 0) + (loot ? thiefEssences(tier) : 0),
    [ESSENCE]: bosses + 2,
  };
}

/**
 * The items a minute the strays are bounded by. Its own number since HOR-9721, which raised the batches' to 250
 * (runLimits.ts ITEMS_A_MINUTE, 100 till then): the essences' bound stays where it was.
 */
const STRAY_ITEMS_A_MINUTE = 100;

/**
 * A build before the Pit's stray Burning Essence beside any Terror drop (HOR-6256: 1 in 550, about one in 12 tier
 * clears; HOR-8179 took it away): the bound it had (HOR-8171), for its runs still under way as the update that brings
 * the Pit goes out (`strays`, runs.ts PIT_VERSION). Over `minutes` of play at twice STRAY_ITEMS_A_MINUTE (an essence
 * may lie beside a drop she leaves), its mean and six of its standard deviations past it, and six more.
 */
export function strayEssencesMost(minutes: number): number {
  const mean = (Math.max(0, minutes) * 2 * STRAY_ITEMS_A_MINUTE) / 550;
  return Math.ceil(mean + 6 * Math.sqrt(mean) + 6);
}

/**
 * Tools of the Trade's run's essences at most (HOR-8111): its own drops' (craftRun.ts craftDropsMost), one of each a
 * wave's end and a smith drop at most, the seven waves and the three smiths each paying one. Kills drop none, so
 * neither the run's length nor its kills count.
 */
function craftEssencesMost(): Record<string, number> {
  return { [ESSENCE]: craftDropsMost(ESSENCE), [HATRED_ESSENCE]: craftDropsMost(HATRED_ESSENCE), [DESTRUCTION_ESSENCE]: craftDropsMost(DESTRUCTION_ESSENCE) };
}

/**
 * Whether an item a Terror tier's run found is the Pit's loot (HOR-8179, pit.ts pitTier), which only its boss pays:
 * not a quest item (the Codex, Inifuss's scroll, a Pandemonium key or organ), Wirt's Leg (Griswold's, which opens the
 * Cow tier), the Diablo Clone's Annihilus (a tier's walking super unique pays it where he falls), or an essence (held
 * apart: essencesMost, and none before the boss).
 */
export function pitLoot(raw: unknown): boolean {
  const item = (raw ?? {}) as Partial<Item>;
  if (isQuestItem(item as Item) || isWirtsLeg(item as Item) || isEssence(item as Item)) return false;
  return !(item.rarity === 'unique' && item.name === 'Annihilus');
}

/**
 * The most loot items (pitLoot) a Pit tier's boss pays (HOR-8179): his picks (items.ts bossPicks: his quest drop, his
 * ordinary one and one more every PICK_TIERS tiers) and his chest's item (upgrades.ts openChest: one, when it holds no
 * level-up she can take).
 */
export const pitItemsMost = (tier: number) => bossPicks(tier) + 1;
