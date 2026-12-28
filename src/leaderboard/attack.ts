// Her character screen's Attack Damage against what makes it (HOR-4306, docs/reference/leaderboard.md#what-makes-a-run-legit):
// the row is Player.weaponDamage (heroStats.ts), which her gear alone builds (items.ts applyGear, gearTotals), times
// what her holy auras, an item's aura and an Iron Wolf's Enchant add to her blows (items.ts attackAdds, enchantAdds);
// Charsi's ranks, shrines and her attributes never touch it. A game edited in memory (29 Oct: a run whose row read
// +99,999,999,999,800%) shows it there, as her gear can't. The service can't run the game's item code (it is the
// whole game's), so this works out the most her gear's Attack Damage can be from what the record holds, the same
// sums gearTotals makes on the same stats, each term taken at its largest; tests/leaderboardAttack.test.ts holds it at
// or over the game's own for every unique, set item and runeword and its numbers equal to items.ts's. Pure, no game
// imports.
import { withJewels, type PackedItem, type PackedMod, type PackedStat } from './pack.ts';
import type { ItemTables, UniqueProp } from './rolls.ts';

/**
 * The most Attack Damage (+%) the row may show, on either hand, whatever she wears: about four times her gear's most
 * on the live boards of 29 Oct (gearAttackDamageMost's highest, +574%: ×6.7) by the most a Paladin's auras add
 * (PALADIN_ADDS), ×270. The boards' highest row is +3,628% (a Paladin's at tiers 40-47; the next +3,529% and +3,473%,
 * the median +259%), 27 times under it; The edited runs' are ×10^8 and ×10^12 of her weapon's, +9,999,999,800% and
 * +99,999,999,999,800%. A run past it is refused whatever its gear, even when the service can't read the item tables.
 */
export const ATTACK_DAMAGE_MOST = 100_000;

/**
 * The most a Paladin's holy auras multiply his Attack Damage by (paladin.ts holyAttacks, every one he has at once):
 * each adds its element's damage to his blows, Attack Damage through the square root a weapon's damage takes
 * (attackDamageOf, at most ×1 + 0.06√added). The live boards' highest of 29 Oct is ×10.4 (his gear's +154% to his
 * row's +2,526%, at tier 111), about 24,000 added a blow; this is 17 times as much added, four times the ratio.
 */
export const PALADIN_ADDS = 40;
/**
 * The most a Druid's Fire Claws multiplies his Attack Damage by (druid.ts, HOR-4942: its fire is on every claw and paw
 * blow as gear's fire is, 253 at 20 points, +22% a point of four fire skills, more with +skills): the Paladin's bound.
 * Without it, every Fire Claws Druid of 20261101.1 was refused as `attack` (181 in its first hour, 1 Nov).
 */
export const DRUID_ADDS = PALADIN_ADDS;
/**
 * The most an aura on an item, hers or her mercenary's (Doom's Holy Freeze, Dragon's Holy Fire, Dream's Holy Shock:
 * a fixed level, which +skills don't raise), or an Iron Wolf's Enchant multiplies anyone's Attack Damage by. The live
 * boards' highest of 29 Oct is ×1.84 (a Barbarian with Doom), an Iron Wolf's ×1.22; this is twice the first.
 */
export const AURA_ADDS = 4;

/**
 * The largest average blow of any weapon base (items.ts BASES, weapons.txt's damage, an ethereal one's half again):
 * an ethereal Thunder Maul's. Its square root (attackDamageOf) is a weapon's own Attack Damage, and flat damage adds
 * to the blow under that root.
 */
export const WEAPON_AVERAGE_MOST = 159.5;
/** items.ts ENHANCED_ATTACK_DAMAGE: a percent of Enhanced Damage is this much Attack Damage. */
export const ENHANCED_ATTACK_DAMAGE = 0.4;
/** items.ts attackDamageOf: the Attack Damage a blow of this average D2 damage makes. */
export const attackDamageOf = (average: number) => 6 * Math.sqrt(average);

/** The game's stats (a magic, rare or white item's mods) whose min and max add half each to a blow (items.ts ADDED_DAMAGE). */
const ADDED_MODS = new Set(['minDamage', 'maxDamage', 'fireMinDamage', 'fireMaxDamage', 'coldMinDamage', 'coldMaxDamage', 'lightningMinDamage', 'lightningMaxDamage', 'magicMinDamage', 'magicMaxDamage']);
/** The per-level mods that add their eighths a level to a blow's maximum (items.ts levelledTotals). */
const ADDED_PER_LEVEL_MODS = new Set(['maxDamagePerLevel', 'fireMaxDamagePerLevel', 'coldMaxDamagePerLevel', 'lightningMaxDamagePerLevel']);
/** D2's stats (a unique's, set item's or runeword's) that itemStats.ts EFFECTS turns into those. */
const ADDED_STATS = new Set(['mindamage', 'maxdamage', 'firemindam', 'firemaxdam', 'lightmindam', 'lightmaxdam', 'coldmindam', 'coldmaxdam', 'magicmindam', 'magicmaxdam']);
const ADDED_PER_LEVEL_STATS = new Set(['item_maxdamage_perlevel', 'item_fire_damagemax_perlevel', 'item_cold_damagemax_perlevel', 'item_ltng_damagemax_perlevel']);
/**
 * Poison's min and max, as mods and as D2's stats: before HOR-3566 (POISON_FLAT_UNTIL) its dose was flat damage on
 * every blow (items.ts poisonOf: the points a frame over its frames, a 256th each), so a build from then showed it.
 */
const POISON_MODS = new Set(['poisonMinDamage', 'poisonMaxDamage']);
const POISON_STATS = new Set(['poisonmindam', 'poisonmaxdam']);
/** The release that carried HOR-3566: a build before it counted gear's poison as flat damage. */
export const POISON_FLAT_UNTIL = '20261027.1';

/** A per-level stat at `level`, D2's way: eighths a level, rounded down (items.ts perLevel). */
const perLevel = (eighths: number, level: number) => Math.floor((eighths * level) / 8);

/** What gearTotals adds up into Attack Damage: Enhanced Damage, added damage (min and max), and Attack Damage itself. */
interface Sums {
  enhanced: number;
  added: number;
  attack: number;
}

/** A D2 stat's share of the sums (itemStats.ts EFFECTS), at character level `level`; a negative one taken as none. */
function addStat(sums: Sums, stat: string, raw: number, level: number) {
  const value = Math.max(0, raw);
  if (stat === 'item_maxdamage_percent') sums.enhanced += value;
  else if (stat === 'item_maxdamage_percent_perlevel') sums.enhanced += perLevel(value, level);
  else if (ADDED_STATS.has(stat)) sums.added += value;
  else if (stat === 'item_normaldamage') sums.added += 2 * value;
  else if (ADDED_PER_LEVEL_STATS.has(stat)) sums.added += perLevel(value, level);
}

/** A mod's share (gearTotals, levelledTotals): a weapon's own Attack Damage (implicit) is the blow's root, not added here. */
function addMod(sums: Sums, [stat, raw, flags = 0]: PackedMod, level: number) {
  const value = Math.max(0, raw);
  if (stat === 'enhancedDamage') sums.enhanced += value;
  else if (stat === 'maxDamagePercentPerLevel') sums.enhanced += perLevel(value, level);
  else if (stat === 'attackDamage' && !(flags & 1)) sums.attack += value;
  else if (ADDED_MODS.has(stat)) sums.added += value;
  else if (ADDED_PER_LEVEL_MODS.has(stat)) sums.added += perLevel(value, level);
}

/** A table property's share at its most: every stat it sets at its `max`. */
function addProps(sums: Sums, props: readonly UniqueProp[], level: number) {
  for (const p of props) for (const { stat } of p.stats) addStat(sums, stat, p.max, level);
}

/**
 * The most any set's own bonuses (sets.txt's partial and full, worn whole) add to the sums, each sum the largest of any
 * set's: the record doesn't say which set a set item is of, and a set's bonuses stand beside its pieces' green ones.
 */
function setsMost(sets: NonNullable<ItemTables['sets']>, level: number): Sums {
  const most: Sums = { enhanced: 0, added: 0, attack: 0 };
  for (const set of Object.values(sets)) {
    const sums: Sums = { enhanced: 0, added: 0, attack: 0 };
    for (const place of set.partial) addProps(sums, place, level);
    addProps(sums, set.full, level);
    most.enhanced = Math.max(most.enhanced, sums.enhanced);
    most.added = Math.max(most.added, sums.added);
  }
  return most;
}

/**
 * The most Attack Damage (+%) her gear and charms give on either hand (gearTotals, at her level: levelledTotals), or
 * null when it can't be told (a set item worn and no sets' table). A weapon's own and flat damage's together are
 * attackDamageOf(its average + the flat), at most WEAPON_AVERAGE_MOST's; Enhanced Damage ENHANCED_ATTACK_DAMAGE a
 * percent; a magic or rare affix's +% Attack Damage as it is. Both hands' weapons are counted for each. `poison`, for a
 * build before POISON_FLAT_UNTIL: poison's dose as flat damage, as it was then.
 */
export function gearAttackDamageMost(items: readonly PackedItem[], level: number, tables: ItemTables | null, poison = false): number | null {
  const sums: Sums = { enhanced: 0, added: 0, attack: 0 };
  let sets = false;
  // Poison's points a frame, min and max, and the longest length (poisonOf takes the lengths' mean), for `poison`.
  let dose = 0;
  let frames = 0;
  // Each item's jewels with it (HOR-4663): a Ruby Jewel's Enhanced Damage raises her blow as the game counts it.
  for (const item of withJewels(items)) {
    const stats = [...(item.s ?? []), ...(item.g ?? []).flat()] as PackedStat[];
    for (const mod of item.m ?? []) addMod(sums, mod, level);
    for (const [stat, value] of stats) addStat(sums, stat, value, level);
    if (item.r === 's') sets = true;
    for (const [stat, value, , length] of item.m ?? []) {
      if (POISON_MODS.has(stat)) dose += Math.max(0, value);
      if (stat === 'poisonMinDamage' && length) frames = Math.max(frames, length);
    }
    for (const [stat, value] of stats) {
      if (POISON_STATS.has(stat)) dose += Math.max(0, value);
      if (stat === 'poisonlength') frames = Math.max(frames, value);
    }
  }
  if (poison) sums.added += (dose * frames) / 256;
  if (sets) {
    if (!tables?.sets) return null;
    const most = setsMost(tables.sets, level);
    sums.enhanced += most.enhanced;
    sums.added += most.added;
  }
  // A weapon's own is rounded to a whole percent (items.ts weapon()) before the flat's goes on: half a percent more.
  return attackDamageOf(WEAPON_AVERAGE_MOST + sums.added / 2) + 0.5 + ENHANCED_ATTACK_DAMAGE * sums.enhanced + sums.attack;
}

/** Her character screen's Attack Damage row as its largest hand: "+259%" → 259, "+12% / +40%" → 40; null when it's none. */
export function shownAttackDamage(stats: readonly { label: string; value: string }[]): number | null {
  const value = stats.find((s) => s.label === 'Attack Damage')?.value.replace(/,/g, '');
  if (!value) return null;
  const hands = [...value.matchAll(/([+-]?\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]));
  return hands.length ? Math.max(...hands) : null;
}
