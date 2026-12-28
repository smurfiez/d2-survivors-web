// Items within their rolls (HOR-2866): the numbers a worn item can have, for the leaderboard's legit rules (legit.ts).
// A magic, rare or white item's mods each within the most its stat rolls anywhere (MOD_CEILINGS, the game's
// items.ts modCeilings, which tests/leaderboardRolls.test.ts holds equal); a unique's D2 stats each within its row of
// uniqueitems.txt, and a set item's within setitems.txt's (HOR-174), which the server reads from the hosted extraction's itemstats.json (never the repo: it's D2's
// table), and the game from its own; a runeword's within runes.txt's and its runes' gems.txt rows (HOR-180), or within
// the other install's row where D2R's and 1.14d's differ (HOR-4810, d2rRows.ts); a jewel's within its own ceilings and
// affixes, and an item's sockets within Larzuk's or its row's (HOR-4663). Pure: its game imports are the runeword
// list and our own uniques' rows (HOR-9089, read beside the extraction's: uniqueRow), plain data with no imports of their own.
import { RUNEWORDS } from '../game/runewordList.ts';
import { OWN_PAST, OWN_UNIQUES } from '../game/ownUniques.ts';
import { SUNDER_CHARMS, WARLOCK_TAB_PROPS } from '../game/d2rItems.ts';
import { otherInstallRow } from './d2rRows.ts';
import { baseUp } from './baseChains.ts';
import type { PackedItem, PackedMod, PackedStat } from './pack.ts';

/** The most one mod of each stat can be, on any base, from any affix, automagic row or base (items.ts modCeilings). */
export const MOD_CEILINGS: Record<string, number> = {
   attackDamage: 62, attackRating: 5, attackRatingPercentPerLevel: 2, attackRatingPerLevel: 33,
   attackRatingPoints: 450, attackSpeed: 40, block: 20, classskills0: 2, classskills1: 2, classskills2: 2,
   classskills3: 2, classskills4: 2, classskills5: 2, classskills6: 2, coldMaxDamage: 140, coldMinDamage: 45,
   coldResist: 45, damage: 41, damageReduced: 25, damageReduction: 11, defense: 100, defensePerLevel: 24, dexterity: 30, energy: 30,
   enhancedDamage: 300, enhancedDefense: 200, fasterBlock: 30, fcr: 20, fhr: 12, fireMaxDamage: 240, fireMinDamage: 170,
   fireResist: 45, frw: 40, goldFind: 80, life: 100, lifeLeech: 9, lifePerLevel: 6, lightningMaxDamage: 480,
   lightningMinDamage: 6, lightningResist: 45, lightRadius: 5, magicFind: 35, magicReduced: 6, mana: 120,
   manaLeech: 9, manaPerLevel: 6, maxDamage: 63, maxDamagePerLevel: 6, minDamage: 20, pickup: 30, poisonLength: 75,
   poisonMaxDamage: 470, poisonMinDamage: 470, poisonResist: 45, replenishLife: 15, skilltab0: 3, skilltab1: 3,
   skilltab10: 3, skilltab11: 3, skilltab12: 3, skilltab13: 3, skilltab14: 3, skilltab15: 3, skilltab16: 3,
   skilltab17: 3, skilltab18: 3, skilltab19: 3, skilltab2: 3, skilltab20: 3, skilltab3: 3, skilltab4: 3, skilltab5: 3,
   skilltab6: 3, skilltab7: 3, skilltab8: 3, skilltab9: 3, stamina: 50, strength: 30, thorns: 20,
};

/**
 * The most one mod of each stat can be on each charm (HOR-1367), by base: the game's items.ts charmCeilings, which
 * tests/leaderboardRolls.test.ts holds equal. A charm's mods are held to these whole, with no ROLL_MARGIN: no charm
 * affix has been retuned, and a Grand Charm's +1 skiller with a margin would let a +2 through.
 */
export const CHARM_CEILINGS: Record<string, Record<string, number>> = {
  'Small Charm': {
    attackRatingPoints: 36, coldMaxDamage: 20, coldMinDamage: 10, coldResist: 11, defense: 30, dexterity: 2, fhr: 5,
    fireMaxDamage: 29, fireMinDamage: 19, fireResist: 11, frw: 3, goldFind: 10, life: 20, lightningMaxDamage: 71,
    lightningMinDamage: 1, lightningResist: 11, magicFind: 7, mana: 17, maxDamage: 3, minDamage: 1,
    poisonMaxDamage: 299, poisonMinDamage: 299, poisonResist: 11, stamina: 16, strength: 2,
  },
  'Large Charm': {
    attackRatingPoints: 77, coldMaxDamage: 30, coldMinDamage: 15, coldResist: 15, defense: 60, dexterity: 5, fhr: 8,
    fireMaxDamage: 43, fireMinDamage: 27, fireResist: 15, frw: 5, goldFind: 22, life: 35, lightningMaxDamage: 90,
    lightningMinDamage: 1, lightningResist: 15, magicFind: 6, mana: 34, maxDamage: 6, minDamage: 2,
    poisonMaxDamage: 299, poisonMinDamage: 299, poisonResist: 15, stamina: 32, strength: 5,
  },
  'Grand Charm': {
    attackRatingPoints: 132, coldMaxDamage: 25, coldMinDamage: 13, coldResist: 30, defense: 100, dexterity: 6,
    fhr: 12, fireMaxDamage: 36, fireMinDamage: 18, fireResist: 30, frw: 7, goldFind: 40, life: 45,
    lightningMaxDamage: 79, lightningMinDamage: 1, lightningResist: 30, magicFind: 12, mana: 59, maxDamage: 10,
    minDamage: 3, poisonMaxDamage: 171, poisonMinDamage: 171, poisonResist: 30, skilltab0: 1, skilltab1: 1,
    skilltab10: 1, skilltab11: 1, skilltab12: 1, skilltab13: 1, skilltab14: 1, skilltab15: 1, skilltab16: 1,
    skilltab17: 1, skilltab18: 1, skilltab19: 1, skilltab2: 1, skilltab20: 1, skilltab3: 1, skilltab4: 1,
    skilltab5: 1, skilltab6: 1, skilltab7: 1, skilltab8: 1, skilltab9: 1, stamina: 50, strength: 6,
  },
};

/**
 * The stats each prefix and each suffix gives a charm (HOR-1367), by base, as `stat+stat`: the game's items.ts
 * charmShapes, which tests/leaderboardRolls.test.ts holds equal. A magic charm's mods are one prefix's and one suffix's
 * at most.
 */
export const CHARM_SHAPES: Record<string, { prefix: string[]; suffix: string[] }> = {
  'Small Charm': {
    prefix: [
      'attackRatingPoints', 'attackRatingPoints+maxDamage', 'coldMaxDamage+coldMinDamage', 'coldResist',
      'coldResist+fireResist+lightningResist+poisonResist', 'defense', 'fireMaxDamage+fireMinDamage', 'fireResist',
      'lightningMaxDamage+lightningMinDamage', 'lightningResist', 'mana', 'maxDamage', 'minDamage',
      'poisonMaxDamage+poisonMinDamage', 'poisonResist', 'stamina'
    ],
    suffix: [
      'coldMaxDamage+coldMinDamage', 'dexterity', 'fhr', 'fireMaxDamage+fireMinDamage', 'frw', 'goldFind', 'life',
      'lightningMaxDamage+lightningMinDamage', 'magicFind', 'maxDamage', 'poisonMaxDamage+poisonMinDamage',
      'strength'
    ],
  },
  'Large Charm': {
    prefix: [
      'attackRatingPoints', 'attackRatingPoints+maxDamage', 'coldMaxDamage+coldMinDamage', 'coldResist',
      'coldResist+fireResist+lightningResist+poisonResist', 'defense', 'fireMaxDamage+fireMinDamage', 'fireResist',
      'lightningMaxDamage+lightningMinDamage', 'lightningResist', 'magicFind', 'mana', 'maxDamage', 'minDamage',
      'poisonMaxDamage+poisonMinDamage', 'poisonResist', 'stamina'
    ],
    suffix: [
      'coldMaxDamage+coldMinDamage', 'dexterity', 'fhr', 'fireMaxDamage+fireMinDamage', 'frw', 'goldFind', 'life',
      'lightningMaxDamage+lightningMinDamage', 'maxDamage', 'poisonMaxDamage+poisonMinDamage', 'strength'
    ],
  },
  'Grand Charm': {
    prefix: [
      'attackRatingPoints', 'attackRatingPoints+maxDamage', 'coldMaxDamage+coldMinDamage', 'coldResist',
      'coldResist+fireResist+lightningResist+poisonResist', 'defense', 'fireMaxDamage+fireMinDamage', 'fireResist',
      'lightningMaxDamage+lightningMinDamage', 'lightningResist', 'magicFind', 'mana', 'maxDamage', 'minDamage',
      'poisonMaxDamage+poisonMinDamage', 'poisonResist', 'skilltab0', 'skilltab1', 'skilltab10', 'skilltab11',
      'skilltab12', 'skilltab13', 'skilltab14', 'skilltab15', 'skilltab16', 'skilltab17', 'skilltab18',
      'skilltab19', 'skilltab2', 'skilltab20', 'skilltab3', 'skilltab4', 'skilltab5', 'skilltab6', 'skilltab7',
      'skilltab8', 'skilltab9', 'stamina'
    ],
    suffix: [
      'coldMaxDamage+coldMinDamage', 'dexterity', 'fhr', 'fireMaxDamage+fireMinDamage', 'frw', 'goldFind', 'life',
      'lightningMaxDamage+lightningMinDamage', 'maxDamage', 'poisonMaxDamage+poisonMinDamage', 'strength'
    ],
  },
};

/** Whether `stats` (a charm's mods' stats, as many times as it has them) are one prefix's and one suffix's at most. */
function fitsShapes(stats: string[], shapes: { prefix: string[]; suffix: string[] }) {
  const want = [...stats].sort().join('+');
  for (const prefix of ['', ...shapes.prefix])
    for (const suffix of ['', ...shapes.suffix]) {
      const got = [prefix, suffix].filter(Boolean).join('+').split('+').filter(Boolean).sort().join('+');
      if (got === want) return true;
    }
  return false;
}

/**
 * The charms' uniques in the game, of each of which a hero carries one, D2's carry1: Gheed's Fortune (HOR-1367), and the
 * ubers' Hellfire Torch and Annihilus (HOR-6135), which a run wears only with a find the service saw (ledger.ts).
 */
export const CARRY_ONE = ["Gheed's Fortune", 'Hellfire Torch', 'Annihilus'];

/** The charm uniques a hero may carry: CARRY_ONE's, and D2R's six Sunder Charms (HOR-9458), of which D2R carries any number. */
const CHARM_UNIQUES = new Set([...CARRY_ONE, ...SUNDER_CHARMS]);

/**
 * Why a charm in a hero's Charms window is none the game gives (HOR-1367), or null: not a charm, a magic one's mod past
 * its base's ceiling (CHARM_CEILINGS) or more than a prefix's and a suffix's (CHARM_SHAPES), a unique that is none of
 * CHARM_UNIQUES, and anything rollFault refuses (a unique's row, with the tables).
 */
export function charmFault(item: PackedItem, tables: ItemTables | null): { fault: RollFault; why: string } | null {
  const ceilings = (tables?.d2r?.charms ?? CHARM_CEILINGS)[item.b];
  if (item.t !== 'charm' || !ceilings) return { fault: 'stat', why: 'no charm in the Charms window' };
  if (item.r === 'u') return CHARM_UNIQUES.has(item.n) ? rollFault(item, tables) : { fault: 'unique', why: `${item.n}: no charm unique the game drops` };
  if (item.r !== 'm') return { fault: 'stat', why: 'a charm that is neither magic nor unique' };
  for (const [stat, value] of item.m ?? []) {
    const most = ceilings[stat];
    if (most === undefined) return { fault: 'stat', why: `${stat}: no stat of a ${item.b}'s` };
    if (value > most) return { fault: 'range', why: `${stat} ${value} past a ${item.b}'s most, ${most}` };
  }
  if (!fitsShapes((item.m ?? []).map(([stat]) => stat), (tables?.d2r?.charmShapes ?? CHARM_SHAPES)[item.b])) return { fault: 'stat', why: `mods no prefix and suffix of a ${item.b}'s give` };
  return rollFault(item, tables);
}

/**
 * The most one mod of each stat can be on a jewel (HOR-4663), a magic one's and a rare one's: the game's items.ts
 * jewelCeilings, which tests/leaderboardRolls.test.ts holds equal. Held to whole, with no ROLL_MARGIN, as a charm's: no
 * jewel affix has been retuned. MOD_CEILINGS leaves the jewel rows out, so a caster row on any other item is refused.
 */
export const JEWEL_CEILINGS: Record<'magic' | 'rare', Record<string, number>> = {
  magic: {
    attackRatingPoints: 100,
    attackSpeed: 15,
    coldMastery: 50,
    coldMaxDamage: 15,
    coldMinDamage: 5,
    coldPierce: 8,
    coldResist: 30,
    defense: 64,
    dexterity: 9,
    energy: 9,
    enhancedDamage: 40,
    fhr: 7,
    fireMastery: 50,
    fireMaxDamage: 50,
    fireMinDamage: 25,
    firePierce: 8,
    fireResist: 30,
    goldFind: 30,
    healStamina: 15,
    life: 20,
    lightningMastery: 50,
    lightningMaxDamage: 100,
    lightningMinDamage: 1,
    lightningPierce: 8,
    lightningResist: 30,
    lightRadius: 1,
    magicFind: 10,
    magicMastery: 50,
    mana: 20,
    maxDamage: 15,
    minDamage: 10,
    poisonMastery: 50,
    poisonMaxDamage: 103,
    poisonMinDamage: 103,
    poisonPierce: 8,
    poisonResist: 30,
    replenishLife: 4,
    stamina: 25,
    strength: 9,
    thorns: 5
  },
  rare: {
    attackRatingPoints: 60,
    coldMastery: 25,
    coldMaxDamage: 10,
    coldMinDamage: 3,
    coldPierce: 4,
    coldResist: 30,
    defense: 40,
    dexterity: 9,
    energy: 9,
    enhancedDamage: 30,
    fhr: 7,
    fireMastery: 25,
    fireMaxDamage: 50,
    fireMinDamage: 25,
    firePierce: 4,
    fireResist: 30,
    goldFind: 30,
    healStamina: 15,
    life: 8,
    lightningMastery: 25,
    lightningMaxDamage: 100,
    lightningMinDamage: 1,
    lightningPierce: 4,
    lightningResist: 30,
    lightRadius: 1,
    magicFind: 10,
    magicMastery: 25,
    mana: 15,
    maxDamage: 9,
    minDamage: 10,
    poisonMastery: 25,
    poisonMaxDamage: 103,
    poisonMinDamage: 103,
    poisonPierce: 4,
    poisonResist: 30,
    replenishLife: 4,
    stamina: 25,
    strength: 9,
    thorns: 5
  }
};

/** The stats each of a jewel's prefixes and suffixes gives, by its rarity (items.ts jewelShapes, held equal by the test). */
export const JEWEL_SHAPES: Record<'magic' | 'rare', { prefix: string[]; suffix: string[] }> = {
  magic: {
    prefix: [
      'attackRatingPoints',
      'attackRatingPoints+lightRadius',
      'coldPierce',
      'coldResist',
      'coldResist+fireResist+lightningResist+poisonResist',
      'defense',
      'enhancedDamage',
      'firePierce',
      'fireResist',
      'healStamina',
      'lightningPierce',
      'lightningResist',
      'magicFind',
      'mana',
      'maxDamage',
      'minDamage',
      'poisonPierce',
      'poisonResist',
      'stamina'
    ],
    suffix: [
      'attackSpeed',
      'coldMastery',
      'coldMaxDamage+coldMinDamage',
      'dexterity',
      'energy',
      'fhr',
      'fireMastery',
      'fireMaxDamage+fireMinDamage',
      'goldFind',
      'life',
      'lightningMastery',
      'lightningMaxDamage+lightningMinDamage',
      'magicFind',
      'magicMastery',
      'maxDamage',
      'minDamage',
      'poisonMastery',
      'poisonMaxDamage+poisonMinDamage',
      'replenishLife',
      'strength',
      'thorns'
    ]
  },
  rare: {
    prefix: [
      'attackRatingPoints',
      'attackRatingPoints+lightRadius',
      'coldPierce',
      'coldResist',
      'coldResist+fireResist+lightningResist+poisonResist',
      'defense',
      'enhancedDamage',
      'firePierce',
      'fireResist',
      'healStamina',
      'lightningPierce',
      'lightningResist',
      'magicFind',
      'mana',
      'maxDamage',
      'minDamage',
      'poisonPierce',
      'poisonResist',
      'stamina'
    ],
    suffix: [
      'coldMastery',
      'coldMaxDamage+coldMinDamage',
      'dexterity',
      'energy',
      'fhr',
      'fireMastery',
      'fireMaxDamage+fireMinDamage',
      'goldFind',
      'life',
      'lightningMastery',
      'lightningMaxDamage+lightningMinDamage',
      'magicFind',
      'magicMastery',
      'maxDamage',
      'minDamage',
      'poisonMastery',
      'poisonMaxDamage+poisonMinDamage',
      'replenishLife',
      'strength',
      'thorns'
    ]
  }
};

/**
 * Whether `stats` are `prefixes` prefixes' and `suffixes` suffixes' at most, `total` in all (HOR-4663): a magic jewel's
 * one and one, a rare one's 3 of a side and 4 in all, each affix's stats as `shapes` list them.
 */
function fitsAffixes(stats: string[], shapes: { prefix: string[]; suffix: string[] }, prefixes: number, suffixes: number, total: number): boolean {
  if (stats.length === 0) return true;
  if (total === 0) return false;
  const take = (shape: string) => {
    const left = [...stats];
    for (const stat of shape.split('+')) {
      const at = left.indexOf(stat);
      if (at < 0) return null;
      left.splice(at, 1);
    }
    return left;
  };
  for (const [kind, room] of [['prefix', prefixes], ['suffix', suffixes]] as const) {
    if (room === 0) continue;
    for (const shape of shapes[kind]) {
      const left = take(shape);
      if (left && fitsAffixes(left, shapes, kind === 'prefix' ? room - 1 : prefixes, kind === 'suffix' ? room - 1 : suffixes, total - 1)) return true;
    }
  }
  return false;
}

/**
 * Why a jewel is none the game drops (HOR-4663), or null: magic or rare alone; each mod within its rarity's ceiling
 * (JEWEL_CEILINGS); a magic one's mods one prefix's and one suffix's at most, a rare one's 3 or 4 affixes' with 3 of a
 * side at most (JEWEL_SHAPES).
 */
function jewelFault(item: PackedItem, tables: ItemTables | null): { fault: RollFault; why: string } | null {
  const rarity = item.r === 'm' ? 'magic' : item.r === 'r' ? 'rare' : null;
  if (!rarity || item.s || item.k || item.j) return { fault: 'stat', why: 'a jewel that is neither magic nor rare' };
  const mods = item.m ?? [];
  for (const [stat, value] of mods) {
    const most = (tables?.d2r?.jewels ?? JEWEL_CEILINGS)[rarity][stat];
    if (most === undefined) return { fault: 'stat', why: `${stat}: no stat of a ${rarity} jewel's` };
    if (value > most) return { fault: 'range', why: `${stat} ${value} past a ${rarity} jewel's most, ${most}` };
  }
  const stats = mods.map(([stat]) => stat);
  const shapes = tables?.d2r?.jewelShapes ?? JEWEL_SHAPES;
  const fits = rarity === 'magic' ? fitsAffixes(stats, shapes.magic, 1, 1, 2) : fitsAffixes(stats, shapes.rare, 3, 3, 4);
  return fits ? null : { fault: 'stat', why: `mods no ${rarity} jewel's affixes give` };
}

/**
 * Why an item's sockets are none the game gives (HOR-4663), or null: a unique's or set item's own (its row's
 * item_numsockets, with the tables), else Larzuk's Essence's, 1 or 2 on a magic item and 1 on a rare, set or unique
 * one, no more than its base's most at item level 41 on (the tables' bases' sockets); never a runeword's, a jewel's or
 * the essence's; no more jewels than sockets, each a jewel within its rolls.
 */
function socketFault(item: PackedItem, tables: ItemTables | null): { fault: RollFault; why: string } | null {
  const sockets = item.k ?? 0;
  if ((item.j?.length ?? 0) > sockets) return { fault: 'stat', why: 'more jewels than sockets' };
  for (const jewel of item.j ?? []) {
    if (jewel.t !== 'jewel') return { fault: 'stat', why: `${jewel.n}: no jewel in a socket` };
    const fault = jewelFault(jewel, tables);
    if (fault) return { ...fault, why: `a jewel's ${fault.why}` };
  }
  if (sockets === 0) return null;
  if (item.r === 'w' || item.t === 'jewel' || item.t === 'essence') return { fault: 'stat', why: 'sockets on an item that takes none' };
  // A crafted item's (HOR-8111) are its socket line's, by its base's elite: its recipe holds them (craftCheck).
  if (item.r === 'c') return null;
  const row = item.r === 'u' ? uniqueRow(tables, item.n) : item.r === 's' ? tables?.setItems?.[item.n] : undefined;
  // Without its row (no tables, or older ones) a unique's or set item's own can't be told from Larzuk's: it passes, as
  // its stats do then.
  if ((item.r === 'u' || item.r === 's') && !row) return null;
  const own = row?.props.find((p) => p.stats.some((st) => st.stat === 'item_numsockets'));
  const larzuk = item.r === 'm' ? 2 : item.r === 'n' ? 6 : 1;
  // An upgraded item's base (HOR-6256): its sockets are the base's it is now, as the game's Larzuk gives them.
  const base = (item.f?.up && baseUp(item.b, item.f.up)) || item.b;
  const most = Math.min(own ? Math.max(own.max, own.par ?? 0) : larzuk, tables?.bases?.[base]?.sockets?.[2] ?? 6);
  return sockets > most ? { fault: 'range', why: `${sockets} sockets past its most, ${most}` } : null;
}

/**
 * How far past today's ceiling a mod may be: an item keeps the mods it dropped with, and an affix retuned since (HOR-232,
 * HOR-258, HOR-313) may have rolled higher then. The stored runs' items of 24 Oct sit within the ceilings; the edited
 * ones are at two to fifty times them.
 */
export const ROLL_MARGIN = 1.25;

/**
 * A class base's StaffMods (HOR-5878), flagged 4 in a packed mod: a single skill's ("skill:battleOrders"), +1 to +3, three
 * at most on an item (items.ts STAFF_MOST and MAX_STAFF_MODS, which tests/leaderboardRolls.test.ts holds equal).
 */
export const STAFF_MOD_MOST = 3;
export const STAFF_MODS_MOST = 3;

/** A uniqueitems.txt property as itemstats.json keeps it: its stats (each with its Properties.txt func), min, max and par. */
export interface UniqueProp {
  stats: { stat: string; func?: number }[];
  min: number;
  max: number;
  par?: number;
}

/**
 * What the rolls need of itemstats.json: each unique's properties, each set item's and its green bonuses' (HOR-174:
 * absent from a hosted extraction older than it), and each base's defense (armor.txt minac-maxac).
 */
/**
 * The limits a game with D2R's Warlock rolls within (HOR-4429): its own items.ts ceilings and shapes with the Warlock's
 * affixes in the pools, and its runewords with the Warlock's five. Absent where the game has no Warlock, which keeps
 * the classic limits above (Codex review 4: a D2R game's legit Warlock grand charm or Vigilance was refused).
 */
export interface D2rLimits {
  mods: Record<string, number>;
  charms: Record<string, Record<string, number>>;
  charmShapes: Record<string, { prefix: string[]; suffix: string[] }>;
  jewels: Record<'magic' | 'rare', Record<string, number>>;
  jewelShapes: Record<'magic' | 'rare', { prefix: string[]; suffix: string[] }>;
  runewords: readonly { name: string; runes: readonly string[] }[];
}

export interface ItemTables {
  uniques: Record<string, { props: UniqueProp[] }>;
  /** A game with D2R's Warlock's limits (D2rLimits); absent, the classic ones. */
  d2r?: D2rLimits;
  /** A set item's alwaysOn (HOR-5125): add func 0's green bonuses, among its own stats; absent before it. */
  setItems?: Record<string, { props: UniqueProp[]; bonus?: UniqueProp[][]; alwaysOn?: UniqueProp[] }>;
  /** HOR-180's: each runeword's properties and each rune's by what it's in; absent from an extraction older than it. */
  runewords?: Record<string, { props: UniqueProp[] }>;
  runes?: Record<string, { weapon: UniqueProp[]; helm: UniqueProp[]; shield: UniqueProp[] }>;
  /** HOR-4663: a base's most sockets at item levels 1-25, 26-40 and 41 on, beside its defense. */
  bases?: Record<string, { defense?: [number, number]; sockets?: [number, number, number] }>;
  /** HOR-4306's: each set's own bonuses (sets.txt), its partial ones by pieces worn and its full one; absent before HOR-174. */
  sets?: Record<string, { partial: UniqueProp[][]; full: UniqueProp[] }>;
}

/**
 * A unique's row: the tables' (the hosted extraction's, or the game's), else
 * ours (ownUniques.ts: Krampus's Horns, HOR-9089, and Krampus's Mask, HOR-9177), which no extraction holds.
 */
const uniqueRow = (tables: ItemTables | null, name: string) => withWarlockTab(name, tables?.uniques[name] ?? (Object.hasOwn(OWN_UNIQUES, name) ? OWN_UNIQUES[name] : undefined));

/**
 * A row with the Warlock tree D2R gives its unique (HOR-9495, d2rItems.ts WARLOCK_TAB_PROPS: Wraithstep's +1), which
 * no extraction's row holds: a game with him rolls it last (itemStats.ts rollUniqueStats). Taken on any tables, as
 * the hosted ones the leaderboard reads are no install's in particular; it does nothing in a game without him.
 */
function withWarlockTab(name: string, row: { props: CheckedProp[] } | undefined): { props: CheckedProp[] } | undefined {
  if (!row || !Object.hasOwn(WARLOCK_TAB_PROPS, name)) return row;
  const { stats, min, max, par, parMax } = WARLOCK_TAB_PROPS[name];
  // Its value checked as a roll from min to max, its tree as one from par to parMax (outsideRow).
  return { ...row, props: [...row.props, { stats, min, max, params: [par, parMax] as [number, number] }] };
}

/** The one unique with neither stats nor mods: Wirt's Leg (items.ts WIRTS_LEG). */
const WIRTS_LEG = "Wirt's Leg";

/**
 * The values a property's stat can hold, as itemStats.ts rollUniqueStats sets them: a roll between min and max, or
 * one of them as such, or its par (a per-level stat's eighths, a length in frames, Ormus' Robes' skill level).
 */
function propRange(p: UniqueProp): [number, number] {
  const par = p.par ?? 0;
  return [Math.min(p.min, p.max, par), Math.max(p.min, p.max, par, 1)];
}

/** A property as outsideRow holds a stat to it: with the params its stat may have, where only some may (withWarlockTab). */
type CheckedProp = UniqueProp & { params?: [number, number] };

/**
 * Why `stats` aren't some of `props`' rolls (rollUniqueStats'): one more than they hold, or one no property of theirs
 * sets to that value (or, where it names them, to that param); null when each is one of theirs.
 */
function outsideRow(stats: PackedStat[], props: CheckedProp[]): string | null {
  const open = props.flatMap((p) => p.stats.map((s) => ({ stat: s.stat, range: propRange(p), params: p.params, used: false })));
  if (stats.length > open.length) return 'more stats than its row';
  for (const [stat, value, param] of stats) {
    const slot = open.find(
      (o) => !o.used && o.stat === stat && value >= o.range[0] && value <= o.range[1] && (!o.params || (param !== undefined && param >= o.params[0] && param <= o.params[1])),
    );
    if (!slot) return `${stat} ${value} outside its row`;
    slot.used = true;
  }
  return null;
}

/** What kind of roll an item's numbers break (HOR-2926): a stat it can't have, a value past its range, a unique's row. */
export type RollFault = 'stat' | 'range' | 'unique' | 'craft';

/**
 * How a crafted item is held to its recipe (HOR-8111): the game's craft.ts makes the item its recipe makes again and
 * says why this one isn't it, or null. Registered by the game as craft.ts loads; with none (the leaderboard's own
 * service, which has no game code), a crafted item is refused.
 */
let craftCheck: ((item: PackedItem) => string | null) | null = null;
export function useCraftCheck(check: ((item: PackedItem) => string | null) | null) {
  craftCheck = check;
}

/**
 * Why an item's numbers are none the game rolls, its kind and a few fixed words, or null. A unique is held to its row
 * only with the tables (`tables`); without them only its shape is.
 */
export function rollFault(item: PackedItem, tables: ItemTables | null): { fault: RollFault; why: string } | null {
  // Its sockets and the jewels in them (HOR-4663), then a jewel as a jewel.
  const sockets = socketFault(item, tables);
  if (sockets) return sockets;
  if (item.t === 'jewel') return jewelFault(item, tables);
  if (item.r === 'u') {
    const unique = (why: string) => ({ fault: 'unique' as const, why });
    if (!item.s) {
      if (item.n === WIRTS_LEG && !item.m?.length) return null;
      // One made in a session whose itemstats.json didn't load (assets.ts) holds its base's own mod alone till the next
      // load rolls its stats (items.ts upgradeItem): legit, as the game's saveCheck has it, as a set item's is
      // (HOR-2987). An affix on it is no drop's.
      const own = item.m ?? [];
      if (item.g || own.length > 1 || own.some(([, , flags = 0]) => !(flags & 1))) return unique('a unique without its stats');
      return modFault(own, tables) ?? defenseFault(item, tables);
    }
    if (!tables) return null;
    const row = uniqueRow(tables, item.n);
    if (!row) return unique(`${item.n}: a unique the game has none of`);
    const outside = outsideRow(item.s, row.props);
    // A unique of ours as a row it had before made it (OWN_PAST, HOR-9177: Krampus's Horns' proc): a record from a page
    // of a build before, or the online server's copy before a batch writes the page's (online/itemCheck.ts checks the raw
    // item, whose tables hold our rows merged: itemStats.ts useItemStats). Every such row was legit.
    const past = outside && Object.hasOwn(OWN_PAST, item.n) && OWN_PAST[item.n].some((old) => outsideRow(item.s!, old.props) === null);
    if (outside && !past) return unique(`${item.n}: ${outside}`);
  } else if (item.r === 's') {
    // A set item (HOR-174): its own stats against its row's properties, each green bonus place against that place's.
    const unique = (why: string) => ({ fault: 'unique' as const, why });
    if (!item.s) {
      // One dropped where the tables had no set items (an extraction older than HOR-174's) holds its base's own mod
      // alone till the game rolls its stats (items.ts makeSetItem, upgradeItem): legit, as the game's saveCheck has it
      // (HOR-2987). An affix or green bonuses on it are no drop's.
      const own = item.m ?? [];
      if (item.g || own.length > 1 || own.some(([, , flags = 0]) => !(flags & 1))) return unique('a set item without its stats');
      return modFault(own, tables) ?? defenseFault(item, tables);
    }
    if (!tables?.setItems) return null;
    const row = tables.setItems[item.n];
    if (!row) return unique(`${item.n}: a set item the game has none of`);
    const stats = item.s;
    const fault = (r: typeof row): string | null => {
      const outside = outsideRow(stats, [...r.props, ...(r.alwaysOn ?? [])]);
      if (outside) return outside;
      if ((item.g?.length ?? 0) > (r.bonus?.length ?? 0)) return 'more green bonuses than its row';
      for (const [k, place] of (item.g ?? []).entries()) {
        const wrong = outsideRow(place, r.bonus![k]);
        if (wrong) return `a green bonus's ${wrong}`;
      }
      return null;
    };
    const why = fault(row);
    // HOR-4810: within the other install's row, D2R's or 1.14d's, where they differ (Sacred Charge, Naj's Circlet).
    const other = why ? otherInstallRow('setItems', item.n, row) : null;
    if (why && !(other && fault(other) === null)) return unique(`${item.n}: ${why}`);
  } else if (item.r === 'w') {
    // A runeword (HOR-180): its stats against its row's properties and its runes' in what it's made on (gems.txt), as
    // items.ts rollRunewordStats rolls them. It always has them: none drops without the tables.
    const unique = (why: string) => ({ fault: 'unique' as const, why });
    const def = (tables?.d2r?.runewords ?? RUNEWORDS).find((d) => d.name === item.n);
    if (!def) return unique(`${item.n}: a runeword the game has none of`);
    if (!item.s) return unique('a runeword without its stats');
    // Its base's automagic mods (HOR-4921) and StaffMods (HOR-5878), beside its stats: each one, within the most it rolls
    // anywhere.
    if ((item.m ?? []).some(([, , flags = 0]) => !(flags & 6))) return unique('a runeword with a mod no automagic row or StaffMods give');
    const auto = modFault(item.m ?? [], tables);
    if (auto) return auto;
    if (!tables?.runewords || !tables.runes) return null;
    const row = tables.runewords[item.n];
    if (!row) return unique(`${item.n}: a runeword the tables have none of`);
    const slot = item.t === 'weapon' ? 'weapon' : item.t === 'shield' ? 'shield' : 'helm';
    const runeProps = def.runes.flatMap((rune) => tables.runes![rune]?.[slot] ?? []);
    const outside = outsideRow(item.s, [...row.props, ...runeProps]);
    // HOR-4810: within the other install's row, D2R's or 1.14d's, where they differ (Famine).
    const other = outside ? otherInstallRow('runewords', item.n, row) : null;
    if (outside && !(other && outsideRow(item.s, [...other.props, ...runeProps]) === null)) return unique(`${item.n}: ${outside}`);
  } else if (item.r === 'c') {
    // A crafted item (HOR-8111): its D2 stats, sockets, name and defense its recipe's, as craft.ts makes it again.
    if (!item.s || !item.x) return { fault: 'craft', why: 'a crafted item without its recipe' };
    if (item.e || item.g || item.m?.length) return { fault: 'craft', why: 'a crafted item with more than its recipe makes' };
    const why = craftCheck ? craftCheck(item) : 'a crafted item, which only the game checks';
    if (why) return { fault: 'craft', why };
    return null;
  } else {
    if (item.e) return { fault: 'stat', why: 'ethereal, on an item that is no runeword' };
    if (item.s) return { fault: 'stat', why: 'D2 stats on an item that is no unique or set item' };
    const mods = modFault(item.m ?? [], tables);
    if (mods) return mods;
    // A +skills prefix, a class's skills or one of its trees, is D2's group 125: an item takes one at most (HOR-1020).
    // One rolled before 19 Oct with two is refused (the owner, 25 Oct), as the game's items.ts baseRollProblem marks it.
    const prefixes = (item.m ?? []).filter(([stat, , flags = 0]) => !(flags & 7) && /^(classskills|skilltab)\d+$/.test(stat));
    if (prefixes.length > 1) return { fault: 'stat', why: 'two +skills prefixes, where an item takes one' };
  }
  return defenseFault(item, tables);
}

/**
 * Why mods are none an item rolls: a stat no item has, or one past its stat's most (MOD_CEILINGS), or StaffMods beyond
 * theirs; or null.
 */
function modFault(mods: PackedMod[], tables: ItemTables | null): { fault: RollFault; why: string } | null {
  const staff = mods.filter(([, , flags = 0]) => flags & 4);
  if (staff.length > STAFF_MODS_MOST) return { fault: 'stat', why: `more than ${STAFF_MODS_MOST} StaffMods` };
  for (const [stat, value, flags = 0] of staff) {
    if (flags !== 4 || !/^skill:[A-Za-z]+$/.test(stat)) return { fault: 'stat', why: `${stat}: a StaffMods stat that is no single skill` };
    if (value > STAFF_MOD_MOST) return { fault: 'range', why: `${stat} ${value} past its StaffMods most, ${STAFF_MOD_MOST}` };
  }
  for (const [stat, value, flags = 0] of mods) {
    if (flags & 4) continue;
    const most = (tables?.d2r?.mods ?? MOD_CEILINGS)[stat];
    if (most === undefined) return { fault: 'stat', why: `${stat}: a stat no item has` };
    if (value > Math.ceil(most * ROLL_MARGIN)) return { fault: 'range', why: `${stat} ${value} past its most, ${most}` };
  }
  return null;
}

/** Why an item's defense is past its base's (armor.txt's, with the tables), or null. */
function defenseFault(item: PackedItem, tables: ItemTables | null): { fault: RollFault; why: string } | null {
  const defense = item.d !== undefined ? tables?.bases?.[item.b]?.defense : undefined;
  // An ethereal runeword's is half again (HOR-180), as D2's.
  const most = defense ? (item.e ? Math.floor(((defense[1] + 1) * 3) / 2) : defense[1] + 1) : 0;
  return defense && item.d! > most ? { fault: 'range', why: `${item.b}: defense ${item.d} past its base's` } : null;
}

/** Why an item's numbers are none the game rolls, in a few fixed words (rollFault's), or null. */
export const rollProblem = (item: PackedItem, tables: ItemTables | null): string | null => rollFault(item, tables)?.why ?? null;
