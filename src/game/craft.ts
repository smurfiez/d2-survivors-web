// Tools of the Trade (HOR-8111, docs/design/2026-11-16-tools-of-the-trade.md, approved 16 Nov): the hero crafts an item
// by surviving waves. After each wave the run pauses on four cards (three until the owner's 26 Nov); the first pick is the item's base, each pick after
// one line of it, and every line's card carries a handicap for the rest of the run. This module is the mode's rules,
// pure and seeded, so the page that plays the run, the replay that proves it and the account object that makes its item
// all deal the same cards (craftRun.ts plays them in a run; saveActions.ts's craft steps are the save's).
//
// - **The base:** one of D2's exceptional weapons or armour (leaderboard/baseChains.ts's middle column), a class's own
//   offered only to that class, or a Ring or an Amulet (JEWELLERY_BASES, HOR-8847), or a quiver to a class whose drops
//   favour its weapon (Arrows and Bolts, HOR-8963). Its card carries no handicap.
// - **A line:** a D2 magic affix group the base can take (items.ts affixGroups), or a line D2's uniques carry
//   (itemStats.ts uniqueLineSpans: +skills, an aura, a chance to cast, -% to enemy resistance, Cannot Be Frozen...) on a
//   base of a type a unique carries it on (every weapon one type), up to the most that type's best unique rolls it at,
//   from the least any unique does (lineGroup, HOR-8619), a class's own only to that class; or the socket line on a base that takes sockets. Never two lines of one group or one D2 stat
//   and param (statGroup, HOR-8928): +2 Blizzard and +3 Glacial Spike share an item, +Blizzard twice never.
// - **The tiers:** white, blue, yellow and unique, the card's colour. A tier sets the line's number with no roll: white
//   its span's least, unique its most, blue and yellow a third and two thirds of the way; no two tiers the same number, a
//   line of fewer than four numbers dropping its lowest tiers (tierValue). The socket line counts the base's elite.
// - **The tier a card comes at** is rolled (TIER_ODDS), Magic Find raising yellow and unique as D2 raises a unique's
//   chance, and lowering white (tierOdds).
// - **The currencies:** the Charged Essence of Hatred deals the pick's cards again; the Festering Essence of
//   Destruction raises one card a tier, its handicap with it. A reroll costs one, a raise 1, 2 and 3 by the tier it
//   leaves (CRAFT_COSTS, raiseCost: the endgame economy's, decided 17 Nov).
// - **The handicaps:** HANDICAPS, drawn at random for each line's card at its tier, stacking to their ceilings.
// - **The item:** D2's crafted quality, orange, named from D2's rare words (items.ts rareWords), its lines its recipe
//   (Item.craft), from which craftedItem makes it again: the account object online, a save's check anywhere.
import type { ClassName } from './classes/kit.ts';
import { kitFor } from './classes/index.ts';
import { BASE_CHAINS } from '../leaderboard/baseChains.ts';
import { SOCKET_LINE } from '../leaderboard/forge.ts';
import { affixGroups, baseOf, classBase, craftedParts, diminishedMagicFind, MF_FACTOR, mostSockets, rareWords, readItem, uniqueList, type AffixGroup, type CraftRecipe, type Item, type ItemType, type StatId } from './items.ts';
import { baseInfo, hasItemStats, statClasses, statMods, uniqueLineSpans, type ItemStat, type UniqueLineSpan } from './itemStats.ts';
import { unpackItem, type PackedItem } from '../leaderboard/pack.ts';
import { useCraftCheck } from '../leaderboard/rolls.ts';
import { CRAFT_ROWS, isOwnUnique } from './ownUniques.ts';
import { AFFIXES as TERROR_AFFIXES } from './terrorAffixes.ts';
import { SKILLTAB_ORDER } from './classes/trees.ts';
import { warlockInstalled, warlockPoolsAside, withoutWarlockPools } from './classes/warlockInstalled.ts';
import { D2R_UNIQUES, GRIMOIRE_UNIQUES } from './classes/warlockItems.ts';

/** The Terror tier whose clear opens the mode for the class (Charsi's "!"). */
export const CRAFT_UNLOCK = 100;
/** The most picks a run takes: the base, then CRAFT_LINES lines. */
export const CRAFT_LINES = 6;
export const CRAFT_PICKS = 1 + CRAFT_LINES;
/** The cards a pick deals. */
export const CARD_COUNT = 4;

/** A card's tier: 0 white, 1 blue, 2 yellow, 3 unique. */
export type Tier = 0 | 1 | 2 | 3;
export const TIERS: readonly Tier[] = [0, 1, 2, 3];
/** The tiers' names, as the card says them: D2's item qualities, as the boon cards' (HOR-8682). */
export const TIER_NAMES = ['Normal', 'Magic', 'Rare', 'Unique'] as const;
/** The tiers' odds at 0% Magic Find, in percent (the design's draft). */
export const TIER_ODDS = [50, 30, 15, 5] as const;

/** What each currency costs a step: a reroll's Charged Essences, a raise's Festering Essences by the tier it leaves. */
export const CRAFT_COSTS = { reroll: 1, raise: [1, 2, 3] } as const;
/**
 * What raising a card from `tier` costs in Festering Essences of Destruction: 1 white to blue, 2 blue to yellow, 3
 * yellow to unique (docs/balance/2026-11-17-endgame-economy.md, decided 17 Nov: a flat 1 made a perfect item 6-12
 * essences). Infinity from unique, which no raise leaves.
 */
export const raiseCost = (tier: Tier): number => (CRAFT_COSTS.raise as readonly number[])[tier] ?? Infinity;

// ——— The tiers ———

/**
 * A line's number at `tier` on its span `min`-`max`: white the least, unique the most, blue and yellow a third and two
 * thirds of the way, rounded; null for a tier the line hasn't. No two tiers give the same number: a span of three
 * numbers starts at blue, of two at yellow, of one (a yes/no line) is unique only.
 */
export function tierValue(min: number, max: number, tier: Tier): number | null {
  const [lo, hi] = [Math.min(min, max), Math.max(min, max)];
  const numbers = hi - lo + 1;
  const first = Math.max(0, 4 - numbers) as Tier;
  if (tier < first) return null;
  if (numbers < 4) return lo + (tier - first);
  return Math.round(lo + ((hi - lo) * tier) / 3);
}

/** The sockets the socket line gives at each tier by the most the base's elite holds (the design's table). */
const SOCKET_TIERS: Record<number, (number | null)[]> = {
  6: [2, 3, 5, 6],
  5: [1, 2, 4, 5],
  4: [1, 2, 3, 4],
  3: [null, 1, 2, 3],
  2: [null, null, 1, 2],
  1: [null, null, null, 1],
};

/** The most sockets the elite of the exceptional `base` holds (its gemsockets past item level 40), 0 for none. */
export function eliteSockets(base: string): number {
  const chain = BASE_CHAINS.find((c) => c[1] === base);
  const elite = chain?.[2] ?? base;
  return Math.max(0, ...(baseInfo(elite).sockets ?? [0]));
}

/** The sockets at `tier` for a base whose elite holds `most`, or null. */
export const socketsAt = (most: number, tier: Tier) => SOCKET_TIERS[Math.min(6, most)]?.[tier] ?? null;

// ——— The tier a card comes at ———

/**
 * The tiers' weights at `magicFind` (percent): Magic Find diminished as D2 diminishes a unique's (MF_FACTOR.unique),
 * its share `m` = 1 + it / 100 raising yellow and unique by m and lowering white by m², blue as it is. At 0% the
 * design's 50/30/15/5; at 300% (167 diminished) white 10%, at 1,000% 6%; never none.
 */
export function tierOdds(magicFind: number): [number, number, number, number] {
  const m = 1 + diminishedMagicFind(magicFind, MF_FACTOR.unique) / 100;
  const weights = [TIER_ODDS[0] / (m * m), TIER_ODDS[1], TIER_ODDS[2] * m, TIER_ODDS[3] * m];
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total) as [number, number, number, number];
}

/** A tier drawn at `magicFind`. */
export function rollTier(magicFind: number, random: () => number): Tier {
  const odds = tierOdds(magicFind);
  let draw = random();
  for (const tier of TIERS) {
    if (draw < odds[tier]) return tier;
    draw -= odds[tier];
  }
  return 3;
}

// ——— The bases ———

/**
 * The bases the first pick deals from for `cls`: D2's exceptional weapons and armour the game has that the class finds as
 * its own (items.ts classBase, its drops' rule): any armour, its class's items, the kinds of weapon it wields; the Ring
 * and the Amulet, everyone's (JEWELLERY_BASES); and the quivers the class finds as its own, by the same rule (QUIVER_BASES:
 * Arrows a bow's, Bolts a crossbow's). The owner, 26 Nov (HOR-8682): the bases follow the class; a Sorceress was dealt an
 * Executioner Sword, a War Javelin and a Battle Scythe.
 */
export function craftBases(cls: ClassName): string[] {
  // Each once (HOR-8682): the Circlet's and the Coronet's chains both give the Tiara, which came up twice as often.
  const names = BASE_CHAINS.map((chain) => chain[1]).filter((name) => !!baseOf(name) && classBase(cls, name));
  const quivers = QUIVER_BASES.filter((name) => classBase(cls, name));
  return [...new Set([...names, ...JEWELLERY_BASES, ...quivers])];
}

/**
 * The jewellery the first pick also deals (the owner, 30 Nov, HOR-8847: "do rings and amulets 6"): D2's crafting is known
 * for its rings and amulets, and its rare ones roll up to six affixes, so they take the six lines as any base. They hold
 * no sockets and have no chain, so the socket line never comes and the Forge's Upgrade has nowhere to take them. Jewels
 * and charms aren't crafted: D2 has no rare or crafted charm, and a rare jewel holds four.
 */
export const JEWELLERY_BASES: readonly string[] = ['Ring', 'Amulet'];

/**
 * What the Ring and the Amulet weigh among the first pick's bases, every other base 1 (the owner, 3 Dec, HOR-9000: "no,
 * if any increase the chance of anu/ring a bit"). A class with more bases saw them less often (a Barbarian's 96 against a
 * Sorceress's 59: a Ring in 4.2% of his deals and 6.8% of hers); weighed, every class sees them half as often again and
 * more (his 6.1%, hers 9.9%), and every other base keeps its share against the rest.
 */
export const JEWELLERY_WEIGHT = 1.5;

/** A base's weight in the first pick's deal (dealCards): JEWELLERY_WEIGHT for the Ring and the Amulet, 1 for any other. */
export const baseWeight = (base: string): number => (JEWELLERY_BASES.includes(base) ? JEWELLERY_WEIGHT : 1);

/**
 * The quivers the first pick also deals (the owner, 2 Dec, HOR-8963: "i think there's no quivers in ToT", then "Yes, add
 * them"): D2's Arrows and Bolts, which have no exceptional tier and so no chain. Each to a class whose drops favour its
 * weapon (craftBases, items.ts classBase). Their lines are the magic rows a dropped one rolls, its weapon's (items.ts
 * affixType); D2 has no unique quiver, so no unique line, and they hold no socket, so no socket line and no Upgrade.
 */
export const QUIVER_BASES: readonly string[] = ['Arrows', 'Bolts'];

// ——— The lines ———

/** A stat of a line: its D2 stat and param, its span, and a proc's or charge's level span. */
export interface LineStat {
  stat: string;
  param?: number;
  min: number;
  max: number;
  level?: [number, number];
}

/** A line a card can offer: its key, its kind, its stats, the group it takes, and a class's own. */
export interface CraftLine {
  key: string;
  kind: 'affix' | 'unique' | 'recipe' | 'socket';
  /** What no other line of the item may share: its affix group, or its D2 stat and param (statGroup). */
  group: string;
  stats: LineStat[];
  cls?: ClassName;
  /** A unique line's: the uniques of its group that roll it at its most, by name (the wiki names them, HOR-8848). */
  from?: string[];
}

/**
 * The lines D2's own crafting recipes lay on a type of item, beyond its magic affixes and its uniques' lines (HOR-9424,
 * the owner, 14 Dec): Knockback on gloves, the fixed line of D2's Hit Power Gloves (cubemain.txt: magic chain gloves +
 * jewel + Ort + perfect sapphire, `knock` 1). It is the one way D2 puts Knockback on gloves: its magic suffix (of the
 * Bear) is melee weapons' alone, and no unique gloves carry it. Here on every gloves base, as a unique line is on every
 * base of its type. A yes/no line, so a card of it is Unique only (tierValue). Its key is `c:` and its stat and param.
 */
export const RECIPE_LINES: Readonly<Partial<Record<ItemType, readonly { stat: string; min: number; max: number }[]>>> = {
  gloves: [{ stat: 'item_knockback', min: 1, max: 1 }],
};

/**
 * The craft lines' editions: what a craft is dealt from, kept on its record from its opening (CraftRecord.edition), as
 * every deal draws from the base's lines by their place, so a line added deals an open craft other cards for the same
 * steps (HOR-9141's lesson). 0: every build before HOR-9424 (no record has an edition); 1: D2's recipe lines
 * (RECIPE_LINES, Knockback on gloves).
 */
export const CRAFT_EDITION = 1;

/** The socket line's key: the Forge's, whose cap counts it on a crafted item (leaderboard/forge.ts capLineCount, HOR-9024). */
export { SOCKET_LINE };

/**
 * This game's affix stats as D2's own (itemstatcost.txt), so a crafted item's every line is a D2 stat, as a unique's
 * (itemStats.ts EFFECTS reads them back). A stat with none here (this game's own pickup radius) is no line.
 */
const D2_STAT: Partial<Record<string, string>> = {
  life: 'maxhp',
  mana: 'maxmana',
  strength: 'strength',
  dexterity: 'dexterity',
  energy: 'energy',
  vitality: 'vitality',
  fireResist: 'fireresist',
  coldResist: 'coldresist',
  lightningResist: 'lightresist',
  poisonResist: 'poisonresist',
  fcr: 'item_fastercastrate',
  frw: 'item_fastermovevelocity',
  attackSpeed: 'item_fasterattackrate',
  magicFind: 'item_magicbonus',
  goldFind: 'item_goldbonus',
  enhancedDamage: 'item_maxdamage_percent',
  minDamage: 'mindamage',
  maxDamage: 'maxdamage',
  fireMinDamage: 'firemindam',
  fireMaxDamage: 'firemaxdam',
  coldMinDamage: 'coldmindam',
  coldMaxDamage: 'coldmaxdam',
  lightningMinDamage: 'lightmindam',
  lightningMaxDamage: 'lightmaxdam',
  attackRatingPoints: 'tohit',
  enhancedDefense: 'item_armor_percent',
  defense: 'armorclass',
  damageReduced: 'normal_damage_reduction',
  magicReduced: 'magic_damage_reduction',
  replenishLife: 'hpregen',
  lifeLeech: 'lifedrainmindam',
  manaLeech: 'manadrainmindam',
  thorns: 'item_attackertakesdamage',
  lightRadius: 'item_lightradius',
  block: 'toblock',
  fasterBlock: 'item_fasterblockrate',
  fhr: 'item_fastergethitrate',
  stamina: 'maxstamina',
  lifeAfterKill: 'item_healafterkill',
  crushingBlow: 'item_crushingblow',
  deadlyStrike: 'item_deadlystrike',
  openWounds: 'item_openwounds',
  cannotBeFrozen: 'item_cannotbefrozen',
  halfFreeze: 'item_halffreezeduration',
  poisonLength: 'item_poisonlengthresist',
  lifePerLevel: 'item_hp_perlevel',
  maxFireResist: 'maxfireresist',
  maxColdResist: 'maxcoldresist',
  maxLightningResist: 'maxlightresist',
  maxPoisonResist: 'maxpoisonresist',
  undeadDamage: 'item_undeaddamage_percent',
  demonDamage: 'item_demondamage_percent',
  attackRating: 'item_tohit_percent',
  lifePercent: 'item_maxhp_percent',
  addExperience: 'item_addexperience',
  absorbFire: 'item_absorbfire',
  absorbCold: 'item_absorbcold',
  absorbLightning: 'item_absorblight',
  healStamina: 'staminarecoverybonus',
  knockback: 'item_knockback',
  preventHeal: 'item_preventheal',
  slowTarget: 'item_slow',
  freezeTarget: 'item_freeze',
  blindTarget: 'item_stupidity',
  pierce: 'item_pierce',
  fireMastery: 'passive_fire_mastery',
  coldMastery: 'passive_cold_mastery',
  lightningMastery: 'passive_ltng_mastery',
  poisonMastery: 'passive_pois_mastery',
};

/** A game stat as a D2 stat and param: a class's +skills and a tree's by D2's class and tab, the rest by D2_STAT. */
function d2Stat(stat: StatId): { stat: string; param?: number } | null {
  const tab = /^skilltab(\d+)$/.exec(stat);
  if (tab) return { stat: 'item_addskill_tab', param: Number(tab[1]) };
  const cls = /^classskills(\d+)$/.exec(stat);
  if (cls) return { stat: 'item_addclassskills', param: Number(cls[1]) };
  const d2 = D2_STAT[stat];
  return d2 ? { stat: d2 } : null;
}

/** An affix group as a line: its stats as D2's (res-all's four, an element's min and max), or null where one has none. */
function affixLine(group: AffixGroup): CraftLine | null {
  const first = d2Stat(group.stat);
  if (!first) return null;
  const stats: LineStat[] = [{ ...first, min: group.min, max: group.max }];
  // D2's Enhanced Damage is two stats of one roll (Properties.txt dmg%): the maximum's and the minimum's, as a unique's.
  if (first.stat === 'item_maxdamage_percent') stats.push({ stat: 'item_mindamage_percent', min: group.min, max: group.max });
  for (const alike of group.alike ?? []) {
    const d2 = d2Stat(alike);
    if (!d2) return null;
    stats.push({ ...d2, min: group.min, max: group.max });
  }
  if (group.also) {
    const d2 = d2Stat(group.also.stat);
    if (!d2) return null;
    stats.push({ ...d2, min: group.also.min, max: group.also.max });
  }
  // A D2 group's affixes share it ("g12:..."); each of this game's own is a group of its own ("s:<stat>", items.ts
  // affixGroups): they all fell into one, "a:s", so +class skills and +tree skills blocked each other (HOR-8682).
  const own = group.key.startsWith('s:');
  return { key: `a:${group.key}`, kind: 'affix', group: own ? `a:${group.key}` : `a:${group.key.split(':')[0]}`, stats, ...(group.cls && { cls: group.cls }) };
}

/**
 * The D2 stats D2's uniques give that a card can offer as a unique's line (the design: whatever makes the best uniques
 * good): +skills, an aura, a chance to cast, -% to enemy resistance and +% to an element's skill damage, Cannot Be
 * Frozen, Ignore Target's Defense, Crushing Blow, Deadly Strike, life and mana leech, Increase Maximum Life, Mosaic's
 * kept charges.
 */
export const UNIQUE_LINE_STATS: ReadonlySet<string> = new Set([
  'item_allskills',
  'item_addclassskills',
  'item_addskill_tab',
  'item_elemskill',
  'item_singleskill',
  'item_aura',
  'item_skillonhit',
  'item_skillonattack',
  // Not when struck nor on a kill (the owner, 26 Nov, HOR-8682): low-level casts that do nothing at Terror 100.
  'passive_fire_pierce',
  'passive_cold_pierce',
  'passive_ltng_pierce',
  'passive_pois_pierce',
  'passive_fire_mastery',
  'passive_cold_mastery',
  'passive_ltng_mastery',
  'passive_pois_mastery',
  'item_cannotbefrozen',
  'item_ignoretargetac',
  'item_crushingblow',
  'item_deadlystrike',
  'lifedrainmindam',
  'manadrainmindam',
  'item_maxhp_percent',
  'item_charge_noconsume',
  // Faster Cast Rate at the unique tier, up to the type's best unique's (the owner, 26 Nov, HOR-8682: "Yes, up to 40"):
  // its magic affix stopped at 20 and only on caster weapons and circlets, where Eschuta's Temper has 40, Vipermagi 30
  // and Magefist 20. One line of it still, as no two lines share a stat and param (takes).
  'item_fastercastrate',
]);

/** A unique line's most where the owner capped it below the best unique's: Faster Cast Rate at 40 (26 Nov, HOR-8682). */
export const LINE_MOST: Readonly<Record<string, number>> = { item_fastercastrate: 40 };

/**
 * The group a D2 stat takes: the stat and its param, no two lines of it on one item (HOR-8928, 1 Dec). Lines that say
 * different things share an item, two of one kind among them, as D2's own do (a Barbarian helm's +3 Battle Orders,
 * +3 Battle Command and +3 Shout): +2 Blizzard and +3 Glacial Spike, +Fire Skills and +Cold Skills, two chances to cast.
 * The same line twice never. Only D2 affixes that share one stat of several still block each other (All Resistances and
 * a single resistance, Enhanced Damage or Attack Rating and the affix giving both: clashes).
 */
const statGroup = (s: { stat: string; param?: number }) => `d:${s.stat}|${s.param ?? ''}`;

/**
 * The unique lines, made once the tables are in (itemStats.ts useItemStats), by the group their bases are of (lineGroup):
 * by `before` (D2's uniques alone, as every build before 20261205.1 made them: uniqueLines, HOR-9141) and whether the
 * Warlock's uniques are set aside (HOR-9473, withoutWarlockPools: as every build before 20261216.2 made them).
 */
const uniqueSpans = new Map<string, Map<string, CraftLine[]>>();

/** The Warlock's uniques (HOR-4429, HOR-9458), by name and by their tables' index. */
const WARLOCK_UNIQUES: ReadonlySet<string> = new Set([...GRIMOIRE_UNIQUES, ...D2R_UNIQUES].flatMap((u) => [u.name, ...(u.index ? [u.index] : [])]));

/** Forgets the unique lines (a test's tables changed). */
export function resetCraftLines() {
  uniqueSpans.clear();
}

/** The class a unique line is for, or undefined for any: a class's +skills, tree, single skill, or Mosaic's charges. */
function lineClass(span: UniqueLineSpan): ClassName | undefined {
  if (span.stat === 'item_charge_noconsume') return 'assassin';
  if (span.stat === 'item_addclassskills') return SKILLTAB_ORDER[span.param ?? -1];
  if (span.stat === 'item_addskill_tab') return SKILLTAB_ORDER[Math.floor((span.param ?? 0) / 3)];
  if (span.stat === 'item_singleskill') {
    const classes = statClasses([{ stat: span.stat, value: 1, ...(span.param !== undefined && { param: span.param }) }]);
    return classes.length === 1 ? classes[0] : undefined;
  }
  return undefined;
}

/**
 * The group whose uniques give a base its unique lines and cap their numbers (HOR-8619): its item type, every weapon one
 * group, as the design has it ("a weapon's lines stay on weapons"). One span across every unique gave a Mage Plate a
 * staff's +5 to All Skills, 18% Life Leech and 75% Crushing Blow, and Demonhide Boots 100% Deadly Strike; now a line's
 * most is its type's best unique's. Grouping weapons by kind took most weapons' lines away (a crossbow kept 6 of 133),
 * so a weapon still takes any weapon unique's line, up to the best weapon's: a sword's All Skills reach Mang Song's +5
 * and its Mana Leech Serpent Lord's 100% (a staff's own line in D2's uniqueitems.txt, not a misread row), at the unique
 * tier only.
 */
const lineGroup = (type: ItemType) => type;

/**
 * The unique lines by the group of bases they're on (lineGroup); none without the tables. Each line's most is its
 * group's best unique's, and its least the least any unique rolls it at (HOR-8619): a type with one unique carrying a
 * line would otherwise hold it at one number, a card of the unique tier only (body armour's Crushing Blow at 25), and the
 * white-to-unique climb the design is about would be gone from those lines. Its proc's or charge's level likewise.
 *
 * D2's uniques, and of ours only what ownUniques.ts CRAFT_ROWS gives (HOR-9141): Krampus's Horns as 20261205.1 had
 * it. That build put the Horns into the tables and a helm's All Skills went from 1-2 to 1-3, every tier with it, with a
 * 20% Increase Maximum Life line beside it: a helm crafted before read "Not legit: not what its recipe makes" (a player's,
 * 5 Dec). The owner kept the new numbers (5 Dec: "crafted goes now to +3 ... we need to keep that") and put the Horns
 * itself at +4, "only that helm": the crafts read its frozen row, never its own, so no number of the Horns moves a
 * crafted item again. `before` leaves ours out, the lines every build before 20261205.1 had: for the check to know the
 * items crafted in them (craftMatches), and for a craft opened in them (CraftState.before).
 */
function uniqueLines(before = false): Map<string, CraftLine[]> {
  // HOR-9473: with the Warlock's rolls set aside, none of his uniques (Opalvein, Entropy Locket...) widen a line.
  const aside = warlockPoolsAside();
  const key = `${before}|${aside}`;
  const made = uniqueSpans.get(key);
  if (made) return made;
  const groupOf = new Map(uniqueList().map((u) => [u.name, lineGroup(u.type)]));
  // A unique of ours counts only by its frozen row, and not at all before 20261205.1.
  const counted = (name: string) => (!isOwnUnique(name) || (!before && Object.hasOwn(CRAFT_ROWS, name))) && !(aside && WARLOCK_UNIQUES.has(name));
  const everywhere = uniqueLineSpans(UNIQUE_LINE_STATS, (name) => (counted(name) ? '' : undefined), CRAFT_ROWS).get('') ?? new Map<string, UniqueLineSpan>();
  const groups = new Map<string, CraftLine[]>();
  for (const [group, spans] of uniqueLineSpans(UNIQUE_LINE_STATS, (name) => (counted(name) ? groupOf.get(name) : undefined), CRAFT_ROWS)) {
    const lines: CraftLine[] = [];
    for (const [id, span] of spans) {
      const sample: ItemStat = { stat: span.stat, value: span.max, ...(span.param !== undefined && { param: span.param }), ...(span.level && { level: span.level[1] }) };
      // Only what the game reads (EFFECTS): a D2 stat with nothing it does here is no line.
      if (!statMods([sample]).length) continue;
      const all = everywhere.get(id);
      // A stat's craft ceiling where the owner set one below the uniques' (Wizardspike's 50 Faster Cast Rate: 40).
      const max = Math.min(span.max, LINE_MOST[span.stat] ?? Infinity);
      const min = Math.min(all?.min ?? span.min, max);
      const level: [number, number] | undefined = span.level && [Math.min(all?.level?.[0] ?? span.level[0], span.level[1]), span.level[1]];
      const key = `u:${span.stat}|${span.param ?? ''}`;
      const cls = lineClass(span);
      // The uniques its most is (a capped line's: each at the cap or past it), for the wiki (HOR-8848).
      const from = [...span.uniques].filter(([, most]) => most >= max).map(([name]) => name).sort();
      lines.push({ key, kind: 'unique', group: statGroup(span), stats: [{ stat: span.stat, ...(span.param !== undefined && { param: span.param }), min, max, ...(level && { level }) }], ...(cls && { cls }), from });
    }
    groups.set(group, lines);
  }
  uniqueSpans.set(key, groups);
  return groups;
}

/** D2's recipe lines on a base of `type` (RECIPE_LINES), each its own D2 stat's group, as a unique line's: never beside it. */
function recipeLines(type: ItemType): CraftLine[] {
  return (RECIPE_LINES[type] ?? []).map((s) => ({ key: `c:${s.stat}|`, kind: 'recipe' as const, group: statGroup(s), stats: [{ stat: s.stat, min: s.min, max: s.max }] }));
}

/** The groups a line takes: its own, and each of its D2 stats with its param (no two lines of one). */
const takes = (line: CraftLine) => [line.group, ...line.stats.map(statGroup)];

/**
 * What acts only on a weapon blow or a physical hit: strikes.ts landStrike's weapon branch (+% Damage to Undead and
 * Demons, Ignore Target's Defense and the other Defense cuts, Life and Mana Stolen, Crushing Blow, Open Wounds), its
 * hitEffects after it (blind, freeze, slow, flee, knockback, Prevent Monster Heal) and Deadly Strike, which doubles a
 * hit's physical part. Attack Rating and added elemental damage stay: they aren't only that.
 */
export const BLOW_ONLY_MODS: ReadonlySet<string> = new Set([
  'crushingBlow', 'openWounds', 'lifeLeech', 'manaLeech', 'deadlyStrike', 'deadlyPerLevel',
  'undeadDamage', 'demonDamage', 'undeadDamagePerLevel', 'demonDamagePerLevel',
  'ignoreDefense', 'targetDefense', 'defensePerHit', 'preventHeal',
  'blindTarget', 'freezeTarget', 'slowTarget', 'fleeTarget', 'knockback',
]);

/** Procs that roll on a weapon blow alone: on striking and on attack (gearSkills.ts rolls both from strikes.ts's blow). */
const BLOW_PROCS = ['proc:hit:', 'proc:attack:'];

/**
 * Whether `cls` lands no physical hit of its own: none of its skills deals physical damage (the Sorceress's, her
 * spells all fire, cold and lightning). D2's plain Attack swings only while no skill is at work (attack.ts), all but
 * never for a hero at Terror 100.
 */
function noPhysicalHits(cls: ClassName): boolean {
  const kit = kitFor(cls);
  return !!kit && Object.values(kit.skills as Record<string, { element: string }>).every((skill) => skill.element !== 'physical');
}

/**
 * Whether `line` does nothing for `cls` (the owner, 26 Nov, HOR-8682: "Ignore Target's Defense" was dealt on a
 * Sorceress's orb): every effect it has acts only on blows the class never lands (BLOW_ONLY_MODS).
 */
export function idleFor(line: CraftLine, cls: ClassName): boolean {
  if (!line.stats.length || !noPhysicalHits(cls)) return false;
  const mods = statMods(line.stats.map((s) => ({ stat: s.stat, value: s.max, ...(s.param !== undefined && { param: s.param }) })));
  return mods.length > 0 && mods.every((mod) => BLOW_ONLY_MODS.has(mod.stat) || BLOW_PROCS.some((p) => mod.stat.startsWith(p)));
}

/**
 * The weak lines no card deals (the owner, 26 Nov, HOR-8682: "drop 1-7", to make the line hunted come sooner): Light
 * Radius, Attacker Takes Damage, Poison Length Reduced, Magic Damage Reduced and Replenish Life, all too small at Terror
 * 100; and on armour, jewellery and charms (anything but a weapon or a quiver) the flat and percent damage lines, a few
 * points that do next to nothing there. A quiver keeps them (HOR-8963): it rolls its weapon's rows at their spans (up to
 * 300% Enhanced Damage, a bow's added damage), and items.ts gearTotals counts them with the rest of the hero's gear, so
 * they're what a quiver is for, not a few points.
 */
export const WEAK_LINE_STATS: ReadonlySet<string> = new Set([
  'item_lightradius', 'item_attackertakesdamage', 'item_poisonlengthresist', 'magic_damage_reduction', 'hpregen',
]);
const DAMAGE_LINE_STATS: ReadonlySet<string> = new Set([
  'firemindam', 'firemaxdam', 'coldmindam', 'coldmaxdam', 'coldlength', 'lightmindam', 'lightmaxdam', 'poisonmindam',
  'poisonmaxdam', 'poisonlength', 'magicmindam', 'magicmaxdam', 'mindamage', 'maxdamage', 'item_maxdamage_percent',
  'item_mindamage_percent',
]);

/** The types whose damage lines aren't weak: a weapon's, and a quiver's, its weapon's rows (HOR-8963). */
const DAMAGE_TYPES: ReadonlySet<ItemType> = new Set(['weapon', 'quiver']);

/** Whether `line` is one of the weak lines no card deals on a base of `type` (WEAK_LINE_STATS, DAMAGE_LINE_STATS). */
export function weakLine(line: CraftLine, type: ItemType): boolean {
  if (line.stats.some((s) => WEAK_LINE_STATS.has(s.stat))) return true;
  return !DAMAGE_TYPES.has(type) && line.stats.length > 0 && line.stats.every((s) => DAMAGE_LINE_STATS.has(s.stat));
}

/**
 * Every line the base named `base` can take for `cls`, the affix groups' first, then the uniques', then D2's recipe
 * lines (from `edition` 1, RECIPE_LINES), then the socket line; none that does nothing for the class (idleFor), nor a
 * weak one (weakLine). `before`: as every build before 20261205.1 had them, D2's uniques alone (uniqueLines, HOR-9141),
 * for the check and a craft opened then. `edition`: the lines' edition a craft was dealt from (CRAFT_EDITION), the
 * latest by default, which holds every line any edition had, so the item check reads it.
 */
export function craftLines(base: string, cls: ClassName, before = false, edition = CRAFT_EDITION): CraftLine[] {
  const known = baseOf(base);
  if (!known) return [];
  const affixes = affixGroups(base, cls)
    .map(affixLine)
    .filter((line): line is CraftLine => !!line && (!line.cls || line.cls === cls) && !idleFor(line, cls) && !weakLine(line, known.type));
  const uniques = (uniqueLines(before).get(lineGroup(known.type)) ?? []).filter((line) => (!line.cls || line.cls === cls) && !idleFor(line, cls) && !weakLine(line, known.type));
  const recipes = edition >= 1 ? recipeLines(known.type).filter((line) => !idleFor(line, cls)) : [];
  const sockets = eliteSockets(base) > 0 ? [{ key: SOCKET_LINE, kind: 'socket' as const, group: 'sockets', stats: [] }] : [];
  return [...affixes, ...uniques, ...recipes, ...sockets];
}

/** The line of `key` on `base` for `cls`, or null; `before` and `edition` for a craft dealt so (CraftState). */
export function lineOf(base: string, cls: ClassName, key: string, before = false, edition = CRAFT_EDITION): CraftLine | null {
  return craftLines(base, cls, before, edition).find((line) => line.key === key) ?? null;
}

/** The lines `state`'s craft is dealt from: its base's, as its opening's build had them (CraftState.before, edition). */
const stateLines = (state: CraftState, base: string) => craftLines(base, state.cls, !!state.before, state.edition ?? 0);

/** The lowest tier `line` has on `base`. */
export function lowestTier(line: CraftLine, base: string): Tier {
  for (const tier of TIERS) if (lineTierOk(line, base, tier)) return tier;
  return 3;
}

/** Whether `line` has a number at `tier` on `base`: every stat of it (and its level) has, or the base's sockets do. */
function lineTierOk(line: CraftLine, base: string, tier: Tier) {
  if (line.kind === 'socket') return socketsAt(eliteSockets(base), tier) !== null;
  return line.stats.every((s) => tierValue(s.min, s.max, tier) !== null);
}

/** `line`'s D2 stats at `tier`, or null for a tier it hasn't (the socket line has none: its sockets are the item's). */
export function lineStats(line: CraftLine, tier: Tier): ItemStat[] | null {
  const out: ItemStat[] = [];
  for (const s of line.stats) {
    const value = tierValue(s.min, s.max, tier);
    if (value === null) return null;
    // A proc's or charge's level climbs with its tier, from its least to its most.
    const level = s.level ? Math.round(s.level[0] + ((s.level[1] - s.level[0]) * tier) / 3) : undefined;
    out.push({ stat: s.stat, value, ...(s.param !== undefined && { param: s.param }), ...(level !== undefined && { level }) });
  }
  return out;
}

// ——— The handicaps ———

export type HandicapId =
  | 'damage'
  | 'fcr'
  | 'ias'
  | 'resist'
  | 'regen'
  | 'healing'
  | 'speed'
  | 'monsters'
  | 'monsterDamage'
  | 'monsterLife'
  | 'eliteAffix'
  | 'packs'
  | 'aura'
  | 'noBelt'
  | 'smiths';

/** The elements a -% damage handicap lowers, each its own. */
export const DAMAGE_KINDS = ['fire', 'cold', 'lightning', 'poison', 'magic', 'physical'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];

interface HandicapDef {
  id: HandicapId;
  /** Its number at each tier (null: not at that tier), and the most the run's stack of it reaches. */
  values: (number | null)[];
  ceiling: number;
}

/**
 * The draft pool (the design's table, approved 16 Nov with it): each tier's number and the stack's ceiling. A hero-side
 * number is negative (-10 is -10%), a monster-side one positive. The Terror affix and the aura count how many; the
 * smiths 1 for Griswold, 2 for Griswold and Hephasto.
 */
export const HANDICAPS: readonly HandicapDef[] = [
  { id: 'damage', values: [-10, -15, -25, -40], ceiling: -75 },
  { id: 'fcr', values: [-10, -20, -30, -40], ceiling: -80 },
  { id: 'ias', values: [-10, -20, -30, -40], ceiling: -80 },
  { id: 'resist', values: [-5, -10, -20, -30], ceiling: -60 },
  { id: 'regen', values: [-25, -50, -75, -100], ceiling: -100 },
  { id: 'healing', values: [-10, -20, -30, -40], ceiling: -80 },
  { id: 'speed', values: [-5, -10, -15, -25], ceiling: -50 },
  { id: 'monsters', values: [10, 20, 30, 50], ceiling: 150 },
  { id: 'monsterDamage', values: [5, 10, 20, 30], ceiling: 100 },
  { id: 'monsterLife', values: [10, 20, 30, 50], ceiling: 150 },
  { id: 'eliteAffix', values: [1, 1, 2, 2], ceiling: 99 },
  { id: 'packs', values: [null, 25, 50, 75], ceiling: 150 },
  { id: 'aura', values: [null, null, 1, 1], ceiling: 2 },
  { id: 'noBelt', values: [null, null, null, 1], ceiling: 1 },
  { id: 'smiths', values: [null, null, 1, 2], ceiling: 2 },
];

const HANDICAP_BY_ID = new Map(HANDICAPS.map((h) => [h.id, h]));

/** The Terror affixes a handicap can put on the elites (terrorAffixes.ts's monster mods), and the auras. */
export const ELITE_AFFIXES = TERROR_AFFIXES.filter((a) => a.kind === 'mod').map((a) => a.id);
export const UNIQUE_AURAS = TERROR_AFFIXES.filter((a) => a.kind === 'aura').map((a) => a.id);

/**
 * A card's handicap: its kind and tier (the card's, rising with it), a -% damage's element, and the Terror affixes or
 * auras it brings, drawn as it's dealt, enough for its top tier (the first `value` of them count).
 */
export interface Handicap {
  id: HandicapId;
  tier: Tier;
  kind?: DamageKind;
  picks?: string[];
}

/** The handicap's number at its tier. */
export const handicapValue = (h: Pick<Handicap, 'id' | 'tier'>) => HANDICAP_BY_ID.get(h.id)?.values[h.tier] ?? 0;

/** A handicap at `tier`: a kind the tier has, each kind alike, drawn with `random`. */
function dealHandicap(tier: Tier, random: () => number): Handicap {
  const open = HANDICAPS.filter((h) => h.values[tier] !== null);
  const def = open[Math.min(open.length - 1, Math.floor(random() * open.length))];
  const h: Handicap = { id: def.id, tier };
  if (def.id === 'damage') h.kind = DAMAGE_KINDS[Math.min(DAMAGE_KINDS.length - 1, Math.floor(random() * DAMAGE_KINDS.length))];
  if (def.id === 'eliteAffix') h.picks = drawn(ELITE_AFFIXES, 2, random);
  if (def.id === 'aura') h.picks = drawn(UNIQUE_AURAS, 2, random);
  return h;
}

/** `n` of `pool`, none twice, drawn with `random`. */
function drawn(pool: readonly string[], n: number, random: () => number): string[] {
  const left = [...pool];
  const out: string[] = [];
  while (out.length < n && left.length) out.push(left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]);
  return out;
}

/**
 * Up to `n` of `pool`, none twice, each draw's odds its `weight` against what's left (the first pick's bases, HOR-9000):
 * one number of `random` a draw, as `drawn` takes.
 */
function drawnWeighed(pool: readonly string[], weight: (name: string) => number, n: number, random: () => number): string[] {
  const left = [...pool];
  const out: string[] = [];
  while (out.length < n && left.length) {
    let at = random() * left.reduce((sum, name) => sum + weight(name), 0);
    let i = 0;
    while (i < left.length - 1 && at >= weight(left[i])) at -= weight(left[i++]);
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

/** The run's handicaps stacked (to their ceilings): what the run plays with (craftRun.ts). */
export interface Handicaps {
  /** -% damage by element (negative). */
  damage: Record<DamageKind, number>;
  fcr: number;
  ias: number;
  resist: number;
  regen: number;
  healing: number;
  speed: number;
  /** +% monsters a wave, their damage and their life. */
  monsters: number;
  monsterDamage: number;
  monsterLife: number;
  /** +% elite packs. */
  packs: number;
  /** The Terror affixes on the elites and the auras on the uniques, none twice. */
  affixes: string[];
  auras: string[];
  noBelt: boolean;
  /** 0, 1 (Griswold) or 2 (Griswold and Hephasto). */
  smiths: number;
}

/** No handicap at all. */
export function noHandicaps(): Handicaps {
  return {
    damage: { fire: 0, cold: 0, lightning: 0, poison: 0, magic: 0, physical: 0 },
    ...{ fcr: 0, ias: 0, resist: 0, regen: 0, healing: 0, speed: 0, monsters: 0, monsterDamage: 0, monsterLife: 0, packs: 0 },
    ...{ affixes: [], auras: [], noBelt: false, smiths: 0 },
  };
}

/** Stacks `a` and `b` toward the ceiling's side, never past it. */
const stack = (a: number, b: number, ceiling: number) => (ceiling < 0 ? Math.max(ceiling, a + b) : Math.min(ceiling, a + b));

/** The handicaps `list` stack to. */
export function stackHandicaps(list: readonly Handicap[]): Handicaps {
  const out = noHandicaps();
  for (const h of list) {
    const def = HANDICAP_BY_ID.get(h.id);
    if (!def) continue;
    const v = handicapValue(h);
    switch (h.id) {
      case 'damage':
        if (h.kind) out.damage[h.kind] = stack(out.damage[h.kind], v, def.ceiling);
        break;
      case 'eliteAffix':
        for (const id of (h.picks ?? []).slice(0, v)) if (!out.affixes.includes(id)) out.affixes.push(id);
        break;
      case 'aura':
        for (const id of (h.picks ?? []).slice(0, v)) if (!out.auras.includes(id) && out.auras.length < def.ceiling) out.auras.push(id);
        break;
      case 'noBelt':
        out.noBelt = true;
        break;
      case 'smiths':
        out.smiths = Math.max(out.smiths, v);
        break;
      default:
        out[h.id] = stack(out[h.id], v, def.ceiling);
    }
  }
  return out;
}

/** The hero's side of `h` as gear mods, put on her for the run (craftRun.ts): the damage, cast and attack speed, resistances, regeneration and speed. */
export function handicapMods(h: Handicaps): { stat: StatId; value: number }[] {
  const MASTERY: Record<DamageKind, StatId> = { fire: 'fireMastery', cold: 'coldMastery', lightning: 'lightningMastery', poison: 'poisonMastery', magic: 'magicMastery', physical: 'attackDamage' };
  const mods: { stat: StatId; value: number }[] = [];
  for (const kind of DAMAGE_KINDS) if (h.damage[kind]) mods.push({ stat: MASTERY[kind], value: h.damage[kind] });
  if (h.fcr) mods.push({ stat: 'fcr', value: h.fcr });
  if (h.ias) mods.push({ stat: 'attackSpeed', value: h.ias });
  if (h.resist) for (const stat of ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'] as const) mods.push({ stat, value: h.resist });
  // Life regeneration as D2's "Heal Stamina Plus N%" reads here: N% more (here less) of all her regeneration.
  if (h.regen) mods.push({ stat: 'healStamina', value: h.regen });
  if (h.speed) mods.push({ stat: 'frw', value: h.speed });
  return mods;
}

/** What a heal (a potion, Replenish Life) is worth under `h`: 1 less its -% Healing. */
export const healingShare = (h: Pick<Handicaps, 'healing'>) => Math.max(0, 1 + h.healing / 100);

// ——— The cards and the run's steps ———

/** A card on the table: its line (the base's name on the first pick), its tier and its handicap (none on the base's). */
export interface Card {
  line: string;
  tier: Tier;
  handicap: Handicap | null;
}

/** A pick taken: its card. */
export type Taken = Card;

/** What the player does at a pick: take a card, deal the three again (Hatred), raise one (Destruction), or leave. */
export type CraftStep = { kind: 'pick'; card: number } | { kind: 'reroll' } | { kind: 'raise'; card: number } | { kind: 'leave' };

/**
 * A run's craft as it stands: its class and the hero's Magic Find as it began, its seed (the run's own: every deal draws
 * from it), the picks taken, the cards on the table, how many times this pick was dealt, and the essences spent.
 */
export interface CraftState {
  cls: ClassName;
  seed: number;
  magicFind: number;
  picks: Taken[];
  offer: Card[] | null;
  /** How many times this pick has been dealt (1 once dealt, +1 a reroll): what its next deal draws from. */
  deals: number;
  spent: { hatred: number; destruction: number };
  left?: true;
  /** Dealt from the lines every build before 20261205.1 had, D2's uniques alone (dealtBefore, HOR-9141): its cards and its item are theirs. */
  before?: true;
  /** The craft lines' edition it is dealt from (CRAFT_EDITION, CraftRecord.edition); none: 0, as every craft before HOR-9424. */
  edition?: number;
}

/**
 * When Krampus's Horns came among a helm's uniques for crafts (HOR-9141), in the server's stamps (ms): 20261205.1's hold
 * on live, 5 Dec 2026, 11:58 CET. A craft is replayed from its record at every step and again at Charsi (craftSave.ts
 * craftOf), so one opened online before it, its item still waiting, is dealt the lines it was opened with, or its player
 * collects another item than the one picked. No craft was open across the hold (online was held). A record with no
 * stamp (offline) is dealt as now.
 */
export const HORNS_LINES_FROM = Date.UTC(2026, 11, 5, 10, 58);

/** Whether the craft that opened at `at` (CraftRecord.at) was dealt before the Horns counted (HORNS_LINES_FROM). */
export const dealtBefore = (at: number | undefined) => at !== undefined && at < HORNS_LINES_FROM;

/**
 * A new craft for `cls` at `magicFind`, from `seed`; `before` for one opened before 20261205.1 (CraftState.before);
 * `edition` the lines' edition it opened with (CraftRecord.edition), the latest by default.
 */
export function newCraft(cls: ClassName, seed: number, magicFind: number, before = false, edition = CRAFT_EDITION): CraftState {
  return { cls, seed: seed >>> 0, magicFind: Math.max(0, Math.round(magicFind)), picks: [], offer: null, deals: 0, spent: { hatred: 0, destruction: 0 }, ...(before && { before: true as const }), ...(edition > 0 && { edition }) };
}

/** murmur3's finaliser. */
function mix(h: number) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32 from the craft's seed, the pick and the deal: each deal its own stream, the same anywhere. */
export function dealStream(seed: number, pick: number, deal: number): () => number {
  let state = mix(seed ^ mix(Math.imul(pick + 1, 0x9e3779b1) ^ mix(Math.imul(deal + 1, 0x7feb352d))));
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whether the craft is done: its last pick taken, or left. */
export const craftDone = (state: CraftState) => !!state.left || state.picks.length >= CRAFT_PICKS;

/** The base picked, or null before the first pick. */
export const craftBase = (state: CraftState) => state.picks[0]?.line ?? null;

/**
 * Whether lines `a` and `b` can't share an item though they say different things: D2 affixes sharing one stat of
 * several (All Resistances and a single resistance; Enhanced Damage or Attack Rating and the affix giving both). The
 * wiki's list marks them (craftLines.ts craftLineRows).
 */
export function clashes(a: CraftLine, b: CraftLine): boolean {
  const own = new Set(takes(a));
  if (!takes(b).some((g) => own.has(g))) return false;
  const said = (l: CraftLine) => l.stats.map(statGroup).sort().join();
  return said(a) !== said(b);
}

/** The lines still open to the next pick: the base's lines, none of a group or stat a pick has taken. */
export function openLines(state: CraftState): CraftLine[] {
  const base = craftBase(state);
  if (!base) return [];
  const all = stateLines(state, base);
  const taken = new Set(state.picks.slice(1).flatMap((p) => {
    const line = all.find((l) => l.key === p.line);
    return line ? takes(line) : [];
  }));
  return all.filter((line) => !takes(line).some((g) => taken.has(g)));
}

/**
 * The base's lines the picks have closed, none picked itself: what the deal no longer offers (openLines), All
 * Resistances after a single resistance, the uniques' line of a stat after its affix. The pick screen lists them, so
 * no Charged Essence goes on rerolling for one (HOR-8999).
 */
export function closedLines(state: CraftState): CraftLine[] {
  const base = craftBase(state);
  if (!base) return [];
  const open = new Set(openLines(state).map((line) => line.key));
  const picked = new Set(state.picks.slice(1).map((p) => p.line));
  return stateLines(state, base).filter((line) => !open.has(line.key) && !picked.has(line.key));
}

/**
 * The next pick's CARD_COUNT cards, dealt from the craft's seed, the pick and the deal: four bases on the first pick; then
 * three lines still open, each at a tier rolled at the craft's Magic Find (raised to the line's lowest), each with its
 * handicap at that tier. Fewer when fewer are open.
 */
export function dealCards(state: CraftState): Card[] {
  const random = dealStream(state.seed, state.picks.length, state.deals);
  if (!state.picks.length) return drawnWeighed(craftBases(state.cls), baseWeight, CARD_COUNT, random).map((line) => ({ line, tier: 0, handicap: null }));
  const base = craftBase(state)!;
  const lines = openLines(state);
  const picked = drawn(
    lines.map((l) => l.key),
    CARD_COUNT,
    random,
  );
  return picked.map((key) => {
    const line = lines.find((l) => l.key === key)!;
    const tier = Math.max(rollTier(state.magicFind, random), lowestTier(line, base)) as Tier;
    return { line: key, tier, handicap: dealHandicap(tier, random) };
  });
}

/** Deals the pick's cards if none are on the table (a wave just ended). */
export function deal(state: CraftState) {
  if (state.offer || craftDone(state)) return;
  state.offer = dealCards(state);
  state.deals++;
}

/** Why a step was refused. */
export type CraftRefusal = 'done' | 'no_offer' | 'card' | 'top' | 'base' | 'no_base' | 'essence';

/**
 * Takes `step` on `state` in place, or says why not, changing nothing: a pick takes its card (the next pick dealt once
 * the next wave ends); a reroll deals the three again; a raise takes the card a tier up, its handicap with it (never the
 * base's, never past unique, never past the line's own top); leaving ends the craft (with a base taken). `essences`:
 * the currencies the hero holds, which a reroll and a raise spend.
 */
export function craftStep(state: CraftState, step: CraftStep, essences: { hatred: number; destruction: number }): CraftRefusal | null {
  if (craftDone(state)) return 'done';
  if (step.kind === 'leave') {
    if (!state.picks.length) return 'no_base';
    state.left = true;
    state.offer = null;
    return null;
  }
  const offer = state.offer;
  if (!offer) return 'no_offer';
  if (step.kind === 'reroll') {
    if (essences.hatred < CRAFT_COSTS.reroll) return 'essence';
    state.spent.hatred += CRAFT_COSTS.reroll;
    state.offer = dealCards(state);
    state.deals++;
    return null;
  }
  const card = offer[step.card];
  if (!Number.isInteger(step.card) || !card) return 'card';
  if (step.kind === 'raise') {
    if (!card.handicap) return 'base';
    if (card.tier >= 3) return 'top';
    const cost = raiseCost(card.tier);
    if (essences.destruction < cost) return 'essence';
    state.spent.destruction += cost;
    const tier = (card.tier + 1) as Tier;
    offer[step.card] = { ...card, tier, handicap: { ...card.handicap, tier } };
    return null;
  }
  state.picks.push(card);
  state.offer = null;
  state.deals = 0;
  return null;
}

/** The handicaps the craft's picks have brought so far, stacked. */
export const craftHandicaps = (state: CraftState) => stackHandicaps(state.picks.flatMap((p) => (p.handicap ? [p.handicap] : [])));

/**
 * Plays `steps` on a new craft of `cls` at `magicFind` from `seed`, dealing each pick as its wave ends, as the run did:
 * the craft as it stands after them, or the first step it refused (its index). What the account object checks a run's
 * steps with, and makes the item from. `before`: dealt as before 20261205.1 (CraftState.before, the record's dealtBefore);
 * `edition`: the lines' edition it opened with (CraftRecord.edition).
 */
export function replayCraft(cls: ClassName, seed: number, magicFind: number, steps: readonly CraftStep[], essences = { hatred: Infinity, destruction: Infinity }, before = false, edition = CRAFT_EDITION): { state: CraftState } | { refused: number; why: CraftRefusal } {
  const state = newCraft(cls, seed, magicFind, before, edition);
  deal(state);
  const left = { ...essences };
  for (const [i, step] of steps.entries()) {
    const why = craftStep(state, step, { hatred: left.hatred - state.spent.hatred, destruction: left.destruction - state.spent.destruction });
    if (why) return { refused: i, why };
    if (step.kind === 'pick') deal(state);
  }
  return { state };
}

// ——— The item ———

/** The recipe the craft's picks make (Item.craft): its lines and tiers in the order picked, and its seed. */
export function craftRecipe(state: CraftState): CraftRecipe {
  return { lines: state.picks.slice(1).map((p) => [p.line, p.tier]), seed: state.seed };
}

/** A crafted item's name from `seed`: one of D2's rare prefixes and one of its suffixes for the base's type. */
export function craftedName(base: string, seed: number): string {
  const itype = baseOf(base)?.itype ?? '';
  const random = dealStream(seed, 99, 0);
  const pick = (words: string[]) => words[Math.min(words.length - 1, Math.floor(random() * words.length))] ?? '';
  const [prefix, suffix] = [pick(rareWords('prefix', itype)), pick(rareWords('suffix', itype))];
  return [prefix, suffix].filter(Boolean).join(' ') || base;
}

/**
 * The crafted item `recipe` makes on `base` for `cls`, its id `id` and price level `level`: its lines' D2 stats at their
 * tiers, its sockets, its name and defense from the recipe's seed. Null for a recipe the base can't take (a line it
 * hasn't, a tier a line hasn't, two lines of one group). The same recipe makes the same item anywhere. `before`: the
 * item every build before 20261205.1 made of it, from D2's uniques alone (uniqueLines, HOR-9141).
 */
export function craftedItem(base: string, cls: ClassName, recipe: CraftRecipe, id: string, level: number, before = false): Item | null {
  const known = baseOf(base);
  if (!known || !craftBases(cls).includes(base) || recipe.lines.length > CRAFT_LINES) return null;
  const all = craftLines(base, cls, before);
  const stats: ItemStat[] = [];
  const taken = new Set<string>();
  let sockets = 0;
  for (const [key, tier] of recipe.lines) {
    const line = all.find((l) => l.key === key);
    if (!line || !TIERS.includes(tier as Tier) || takes(line).some((g) => taken.has(g))) return null;
    for (const g of takes(line)) taken.add(g);
    if (line.kind === 'socket') {
      const n = socketsAt(eliteSockets(base), tier as Tier);
      if (n === null) return null;
      sockets = n;
      continue;
    }
    const rolled = lineStats(line, tier as Tier);
    if (!rolled) return null;
    stats.push(...rolled);
  }
  const parts = craftedParts(base, stats, recipe.seed);
  if (!parts) return null;
  return {
    id,
    base,
    rarity: 'crafted',
    name: craftedName(base, recipe.seed),
    level,
    ...parts,
    stats,
    ...(sockets > 0 && { sockets }),
    craft: { lines: recipe.lines.map(([k, t]) => [k, t]), seed: recipe.seed },
  };
}

/**
 * Whether `item` is a crafted item whose lines, name and sockets are its recipe's own: an edited one isn't. Its sockets
 * are its socket line's, or the one Larzuk's Essence gives a crafted item with none (items.ts socketRefusal,
 * larzukSockets: a rare's one, where its base takes any). HOR-8620: held to the recipe's alone, an honest item Larzuk
 * socketed read "Not legit", and Charsi and the Forge refused it online.
 *
 * Its recipe's as the game makes it now, or as every build before 20261205.1 made it (HOR-9141): that build put
 * Krampus's Horns among a helm's uniques and moved every tier of a helm's All Skills, so a helm crafted before it (+1 at
 * yellow, +2 at unique) read "Not legit". Both are honest, and neither is ever flagged for the other's numbers.
 */
export function craftMatches(item: Item, cls: ClassName): boolean {
  if (matchesRecipe(item, cls, false) || matchesRecipe(item, cls, true)) return true;
  // HOR-9473: where the Warlock is installed (HOR-4429) his uniques widen their types' lines (Faster Cast Rate, Life), so
  // an item another class crafted before 20261216.2 is also its recipe's as the lines without him make it.
  return warlockInstalled && cls !== 'warlock' && withoutWarlockPools(() => matchesRecipe(item, cls, false) || matchesRecipe(item, cls, true));
}

function matchesRecipe(item: Item, cls: ClassName, before: boolean): boolean {
  if (item.rarity !== 'crafted' || !item.craft) return false;
  const made = craftedItem(item.base, cls, item.craft, item.id, item.level, before);
  if (!made) return false;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const sockets = item.sockets ?? 0;
  const socketsOk = sockets === (made.sockets ?? 0) || (!made.sockets && sockets === 1 && mostSockets(item) > 0);
  return made.name === item.name && same(made.stats, item.stats) && socketsOk && made.defense === item.defense;
}

/** Every class, in D2's order: one of them made a crafted item, a class's own line or base saying which. */
const ALL_CLASSES: readonly ClassName[] = SKILLTAB_ORDER;

/**
 * Why a packed crafted item (the leaderboard's, the online server's) isn't what its recipe makes for any class, or null:
 * its stats, sockets, name and defense as craftedItem makes them, its tempers and upgrade apart (they're the Forge's).
 * Fails closed (HOR-8111): without the item tables its recipe can't be made again, so the item is refused, as rolls.ts
 * refuses one with no check registered. (The page's own save check waits for its tables instead: saveCheck.ts.)
 */
export const CRAFT_UNCHECKED = 'a crafted item whose recipe cannot be checked without the item tables';
export function craftFault(packed: PackedItem): string | null {
  if (!hasItemStats()) return CRAFT_UNCHECKED;
  const item = readItem(unpackItem(packed));
  if (!item?.craft) return 'a crafted item the game cannot read';
  return ALL_CLASSES.some((cls) => craftMatches(item, cls)) ? null : 'not what its recipe makes';
}

useCraftCheck(craftFault);

/** Whether a crafted recipe's base and lines suit any class (a class's own line or base names only its class). */
export function craftClasses(base: string, recipe: CraftRecipe, classes: readonly ClassName[]): ClassName[] {
  return classes.filter((cls) => !!craftedItem(base, cls, recipe, 'x', 1));
}

// ——— What the cards say ———

/** A card's line in words: "+41 to Life" (its D2 stats as an item box words them), the base's name, or "Socketed (3)". */
export type LineWords = (stats: ItemStat[]) => string[];

/** The handicap's words on its card: "-25% Fire Damage", "Monsters Have +20% Life", "Griswold Joins The Smith". */
export function handicapText(h: Handicap): string {
  const v = handicapValue(h);
  switch (h.id) {
    case 'damage':
      return `${v}% ${h.kind ? h.kind[0].toUpperCase() + h.kind.slice(1) : ''} Damage`;
    case 'fcr':
      return `${v}% Faster Cast Rate`;
    case 'ias':
      return `${v}% Increased Attack Speed`;
    case 'resist':
      return `All Resistances ${v}`;
    case 'regen':
      return `${v}% Life Regeneration`;
    case 'healing':
      return `${v}% Healing`;
    case 'speed':
      return `${v}% Faster Run/Walk`;
    case 'monsters':
      return `+${v}% Monsters Each Wave`;
    case 'monsterDamage':
      return `Monsters Deal +${v}% Damage`;
    case 'monsterLife':
      return `Monsters Have +${v}% Life`;
    case 'eliteAffix':
      return `Elites: ${(h.picks ?? []).slice(0, v).map(affixName).join(', ')}`;
    case 'packs':
      return `+${v}% Elite Packs`;
    case 'aura':
      return `Uniques: ${(h.picks ?? []).slice(0, v).map(affixName).join(', ')}`;
    case 'noBelt':
      return 'No Potions in the Belt';
    case 'smiths':
      return v >= 2 ? 'Griswold and Hephasto Join The Smith' : 'Griswold Joins The Smith';
  }
}

/** A Terror affix's name (Extra Strong, Might Aura). */
const affixName = (id: string) => TERROR_AFFIXES.find((a) => a.id === id)?.name ?? id;

/** Sums `pieces`' numbers: what a reroll or a raise costs the hero, for the panel. */
export const totalSpent = (state: CraftState) => state.spent.hatred + state.spent.destruction;

/** A number shown at most two decimals: the tier odds' percents. */
export const percent = (share: number) => Math.round(share * 1000) / 10;
