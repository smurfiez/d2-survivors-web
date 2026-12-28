// Charsi's Forge's rules (HOR-6256, docs/design/2026-11-03-tempering.md): which of an item's lines a temper raises and by
// how much, its chance, the Hellforge's outcomes and the services' prices. The game (game/forge.ts) and the leaderboard
// service read them alike, as the service rolls every try (the owner, 3 Nov: "server must know about every anvil attempt
// to avoid scum saving"). Pure, with no game import: tests/forgeRules.test.ts holds its stat lists to the game's.
import { baseTier } from './baseChains.ts';
import type { LbRarity } from './pack.ts';

/**
 * A temper raises an amount by 40% of its value as the item rolled it, never of what it is now (the owner, 3 Nov; a
 * fifth until HOR-7514, the owner, 9 Nov: "+1 skill is way stronger than the other lines", "instead of +20 to +40%").
 * A skill line still rises a level a temper, with no limit.
 */
export const TEMPER_STEP = 0.4;

/** Each service's price in Burning Essences of Terror. */
export const TEMPER_COST = 1;
export const CLEAN_COST = 1;
export const HELLFORGE_COST = 1;
/** Undo last temper's (HOR-7782, the owner, 12 Nov: "undo last temper for 3 essences"): dearer than a temper, so aiming costs. */
export const UNDO_COST = 3;
/** Upgrade's, to exceptional and then to elite. */
export const UPGRADE_COSTS = [3, 6] as const;

/**
 * The most tempers Temper puts on any item (the owner, 5 Nov, HOR-6667: "limit to +X tempers only per item + hellforge
 * only", X = 10): past its own cap (temperCap) only the Hellforge raises it, a god tier doubling it.
 */
export const TEMPER_MOST = 10;

/**
 * The tempers each of an item's temper lines grants it (HOR-7782, the owner, 12 Nov: "each line on the item grants it 2
 * tempers, up to 10 for the item"): a cap on the item, not on a line, so all of them may land on one line.
 */
export const TEMPERS_A_LINE = 2;

/**
 * An item's own cap, by how many temper lines it has (temperLines, the ones the anvil lights): 2 a line, at most
 * TEMPER_MOST. 1 line 2, 3 lines 6, 4 lines 8, 5 or more 10. The Hellforge opens there (hellforgeOpen).
 */
export const temperCap = (lineCount: number) => Math.max(0, Math.min(TEMPER_MOST, TEMPERS_A_LINE * lineCount));

/**
 * The Hellforge's outcomes and their chances: every temper lost or every temper doubled, nothing between (the owner, 5
 * Nov: "60/40 or 50/50. remove the does nothing"; 60/40 against until HOR-7514, the owner, 9 Nov: "reduce the hellforge
 * failure to 30% rate"). A god tier once an item (the owner, 5 Nov, HOR-6667: "only 1 hellforge per item"): never
 * Hellforged again while it holds that doubling. A brick no longer uses it up (HOR-9015, the owner, 3 Dec: "lets not
 * brick items and "unbrick" existing items"): tempered back to its cap, the item goes to the Hellforge again, till it
 * goes god tier. And a god tier Cleaned goes again (HOR-9247, the owner, 8 Dec: "yes", to "Allow the Hellforge again:
 * Clean takes all 20 tempers off, so the item can only climb back to 20"): an item never holds more than one doubling.
 */
export const HELLFORGE_ODDS = { brick: 0.3, god: 0.7 } as const;
export type HellforgeOutcome = keyof typeof HELLFORGE_ODDS;

/**
 * What the Forge has done to an item, as the item and the leaderboard's record keep it. Its lines as rolled stay as
 * they were (an item's own roll, rollMatches): the tempers sit on top, as its jewels do.
 */
export interface ForgeState {
  /** Tempers by line (a line's key, temperLines), each how many it holds; none with none. */
  t?: Record<string, number>;
  /**
   * How many bases Upgrade took it up from the one it dropped on (1 or 2), which it keeps as its own (Item.base, the
   * record's `b`): its roll is still that base's, and the game reads it on the upgraded one (items.ts withUpgrade).
   */
  up?: number;
  /** It went to the Hellforge (HOR-6667), brick or god tier, since its last Clean (HOR-9247: Clean takes it off). */
  hf?: 1;
  /**
   * Its Hellforge went god tier (HOR-9015) and it holds that doubling still, which closes its Hellforge: Upgrade keeps
   * it so, and Clean takes it off with the tempers (HOR-9247; it kept it until then, the item closed for good). Counting
   * can't tell one: HOR-9024 raised crafted items' caps, so one made at the old cap may hold no more than the new. Items
   * from before it are marked once as the save comes up to version 23 (game/forge.ts markGodTier), and ones Cleaned
   * before HOR-9247 unmarked once as it comes up to 25 (reopenCleaned).
   */
  g?: 1;
  /** The head of the service's record of it, which a try must name to be taken. */
  h?: string;
}

/**
 * The key of the line the item's last try raised (HOR-7782): set by a temper that took, gone with any other try. Undo
 * takes back that temper alone. The game keeps it beside the Forge state, never in it (Item.forgeLast), so a build
 * before it reads the item as it did.
 */
export type LastTemper = string | undefined;

/** The chance the next temper takes on an item holding `held`: all for the first, then 1 in (1 + held / 4). */
export function temperChance(held: number): number {
  return held <= 0 ? 1 : 1 / (1 + held / 4);
}

/** How many tempers the item holds, on all its lines. */
export function heldTempers(forge: ForgeState | undefined): number {
  return Object.values(forge?.t ?? {}).reduce((sum, n) => sum + n, 0);
}

/** Whether Temper refuses an item of `rarity` whatever it holds: a magic one (HOR-6743). */
export const temperRefused = (rarity: LbRarity) => rarity === 'magic';

/**
 * The most tempers an item of `lineCount` temper lines holds as it stands (HOR-7784's "Tempered (3/6)"): its cap, or
 * twice it where its Hellforge went god tier (hellforgeDone: Hellforged and more than its cap held).
 */
export function temperMost(forge: ForgeState | undefined, lineCount: number, oldCount = lineCount): number {
  const cap = temperCap(lineCount);
  // A god tier made before HOR-9024 raised its cap holds twice the old one, which may be under twice the new.
  return hellforgeDone(forge, lineCount, oldCount) ? Math.max(cap, heldTempers(forge)) : cap;
}

/**
 * Whether an item of `lineCount` temper lines holds a god tier's doubling, its Hellforge closed (HOR-6667, HOR-9015):
 * its mark (`g`), which Upgrade keeps and Clean takes off (HOR-9247: Cleaned, it goes again). Or, on a state the mark's
 * migration never saw (the old service's records), Hellforged and holding more than its cap, which only a doubling
 * gives: never a brick, which holds its cap or fewer and goes to the Hellforge again at it. `oldCount`: the lines its cap
 * counted before HOR-9415 (a runeword's automagic apart from the D2 stat line its box sums it into), where more: a brick
 * tempered back to that cap holds more than today's and no doubling.
 */
export const hellforgeDone = (forge: ForgeState | undefined, lineCount: number, oldCount = lineCount) =>
  !!forge?.g || (!!forge?.hf && heldTempers(forge) > Math.max(temperCap(lineCount), temperCap(oldCount)));

/** Whether Temper's done with an item of `lineCount` temper lines: holding its cap or more, which only the Hellforge raises. */
export const temperFull = (forge: ForgeState | undefined, lineCount: number) => heldTempers(forge) >= temperCap(lineCount);

/**
 * Whether the Hellforge takes an item of `lineCount` temper lines: at its own cap or past it (HOR-7782), never while it
 * holds its god tier's doubling (hellforgeDone); after a brick again, once Temper brings it back to its cap (HOR-9015),
 * and after a Clean the same (HOR-9247).
 */
export const hellforgeOpen = (forge: ForgeState | undefined, lineCount: number, oldCount = lineCount) => {
  const cap = temperCap(lineCount);
  return !hellforgeDone(forge, lineCount, oldCount) && cap > 0 && heldTempers(forge) >= cap;
};

/** The Hellforge's outcome for a draw in [0, 1). */
export function hellforgeOutcome(draw: number): HellforgeOutcome {
  return draw < HELLFORGE_ODDS.brick ? 'brick' : 'god';
}

/**
 * The tempers after the Hellforge: none for a brick (the item as it rolled, its chance 100% again), each line's
 * doubled for god tier; marked Hellforged either way (`hf`), and a god tier marked so (`g`), which closes its
 * Hellforge till a Clean (hellforgeDone; HOR-9015, HOR-9247). The item stays open to the rest of the Forge.
 */
export function hellforged(forge: ForgeState | undefined, outcome: HellforgeOutcome): ForgeState {
  const { t, ...kept } = forge ?? {};
  const rest: ForgeState = { ...kept, hf: 1 };
  if (outcome === 'brick') return rest;
  if (!t) return { ...rest, g: 1 };
  // Never past what a save or a record may hold (MOST_ON_A_LINE), which would make the item unreadable.
  return { ...rest, g: 1, t: Object.fromEntries(Object.entries(t).map(([k, n]) => [k, Math.min(n * 2, MOST_ON_A_LINE)])) };
}

/** A line of an item as rolled: a D2 stat of a unique's, set item's or runeword's, or one of an item's mods. */
export interface RawLine {
  stat: string;
  value: number;
  /** A proc's or a charge's skill level (a D2 stat's `level`). */
  level?: number;
  /** A mod that comes with the base (its own damage or defense): never tempered. */
  implicit?: boolean;
}

/** What a temper does to a line: a level rises by 1, an amount by TEMPER_STEP of its roll. */
export type LineKind = 'level' | 'amount';

/** A line a temper can raise: its key, what it is, and the places it covers in its list (a damage range has two). */
export interface TemperLine {
  key: string;
  kind: LineKind;
  at: number[];
  /**
   * The item's rolled lines it sums, where more than one (HOR-8275: Chains of Honor's All Resistances, the runeword's
   * own and its Um rune's): each still grants the item its tempers (temperLineCount).
   */
  rolls?: number;
  /**
   * The places in the item's mod list of a runeword's automagic its box sums into this D2 stat line (HOR-9415, the
   * owner, 14 Dec: "(a)"): Phoenix's Enhanced Damage and its Paladin shield's. One line for the cap; a temper raises
   * each part by 40% of its own roll (joinedLines).
   */
  mods?: number[];
}

/**
 * The temper lines an item's cap counts (temperCap): one a line, a line summed from several rolls one a roll (HOR-8275),
 * so summing them into one line moved no item's cap.
 */
export const temperLineCount = (lines: readonly Pick<TemperLine, 'rolls'>[]) => lines.reduce((n, line) => n + (line.rolls ?? 1), 0);

/** The socket line's key in a crafted item's recipe (Item.craft, PackedItem.x): Tools of the Trade's (craft.ts). */
export const SOCKET_LINE = 's';
/**
 * The yes/no lines a crafted item may hold that no temper raises (NEVER_MOD): Cannot Be Frozen, a unique line, and
 * Knockback, D2's Hit Power Gloves recipe line on gloves (HOR-9424, craft.ts RECIPE_LINES).
 */
const CRAFT_FLAG_STATS: readonly string[] = ['item_cannotbefrozen', 'item_knockback'];

/**
 * The lines an item's cap counts (temperCap): its temper lines (temperLineCount), and on a crafted item (HOR-9024, the
 * owner, 3 Dec: "Yes, count them") its socket line and its Cannot Be Frozen too, one each, though no temper raises
 * them: 4 temper lines with both are 6, 10 tempers. Its Knockback likewise (HOR-9424), a craft line no temper raises. Read from the item alone (its recipe's keys, its D2 stats), so the
 * game, the online server and the leaderboard's service count alike. Every other item, a unique's sockets or Cannot Be
 * Frozen among them, counts its temper lines alone; an item with none counts none (Temper has nothing to raise).
 */
export function capLineCount(lines: readonly Pick<TemperLine, 'rolls'>[], rarity: LbRarity, recipe: readonly string[] = [], stats: readonly string[] = []): number {
  const count = temperLineCount(lines);
  if (!count || rarity !== 'crafted') return count;
  return count + (recipe.includes(SOCKET_LINE) ? 1 : 0) + CRAFT_FLAG_STATS.filter((stat) => stats.includes(stat)).length;
}

/** The key of the line holding `key` (one of a line's places, before HOR-6788, HOR-8275 or HOR-9415 made them one); `key` on none. */
export function lineOwner(lines: readonly Pick<TemperLine, 'key' | 'at' | 'mods'>[], key: string): string {
  return lines.find((line) => line.key === key || line.at.some((at) => `${line.key[0]}${at}` === key) || line.mods?.some((at) => `m${at}` === key))?.key ?? key;
}

/** D2 stats whose number is a skill's or an aura's level: +1 to all skills, a class's, a tree's, one skill's, an aura's. */
const LEVEL_STATS = new Set([
  'item_allskills', 'item_elemskill', 'item_addclassskills', 'item_addskill_tab', 'item_singleskill', 'item_nonclassskill',
  'item_aura', 'item_magicarrow', 'item_explosivearrow',
]);

/** D2 stats whose level is their `level`, their number a chance or charges: a chance to cast's, a charge's. */
const LEVEL_FIELD_STATS = new Set([
  'item_skillonhit', 'item_skillonattack', 'item_skillongethit', 'item_skillonkill', 'item_skillondeath',
  'item_skillonlevelup', 'item_charged_skill',
]);

/**
 * D2 stats that are amounts and do something in the game (itemStats.ts EFFECTS, held equal by the test). The rest a
 * temper never raises: a yes/no (Cannot Be Frozen, Ignore Target's Defense), sockets, and what does nothing here.
 */
export const AMOUNT_STATS = new Set([
  'strength', 'dexterity', 'energy', 'vitality', 'maxhp', 'item_hp_perlevel', 'hpregen', 'maxstamina', 'item_stamina_perlevel',
  'staminarecoverybonus', 'item_regenstamina_perlevel', 'item_fastercastrate', 'item_fasterattackrate',
  'item_fastermovevelocity', 'item_magicbonus', 'item_goldbonus', 'item_armor_percent', 'armorclass', 'damageresist',
  'normal_damage_reduction', 'fireresist', 'coldresist', 'lightresist', 'poisonresist', 'maxfireresist', 'maxcoldresist',
  'maxlightresist', 'maxpoisonresist', 'item_attackertakesdamage', 'item_attackertakeslightdamage', 'lifedrainmindam',
  'item_crushingblow', 'item_deadlystrike', 'item_deadlystrike_perlevel', 'item_openwounds', 'item_pierce',
  'item_healafterkill', 'item_healafterdemonkill', 'item_poisonlengthresist', 'item_undeaddamage_percent',
  'item_demondamage_percent', 'tohit', 'item_tohit_percent', 'passive_fire_mastery', 'passive_cold_mastery',
  'passive_ltng_mastery', 'passive_pois_mastery', 'passive_fire_pierce', 'passive_cold_pierce', 'passive_ltng_pierce',
  'passive_pois_pierce', 'item_maxdamage_percent', 'item_mindamage_percent', 'item_normaldamage', 'poisonmindam',
  'poisonmaxdam', 'toblock', 'item_fasterblockrate', 'item_fastergethitrate', 'item_reducedprices',
  'item_absorbfire_percent', 'item_absorbcold_percent', 'item_absorblight_percent', 'item_absorbfire', 'item_absorbcold',
  'item_absorbmagic', 'item_absorblight', 'item_absorb_fire_perlevel', 'item_absorb_cold_perlevel',
  'item_absorb_ltng_perlevel', 'item_vitality_perlevel', 'item_maxdamage_perlevel', 'item_fire_damagemax_perlevel',
  'item_cold_damagemax_perlevel', 'item_ltng_damagemax_perlevel', 'item_armor_perlevel', 'item_find_magic_perlevel',
  'item_damage_demon_perlevel', 'item_resist_ltng_perlevel', 'item_thorns_perlevel', 'item_tohit_perlevel',
  'item_tohitpercent_perlevel', 'item_strength_perlevel', 'item_dexterity_perlevel', 'item_maxdamage_percent_perlevel',
  'item_damage_undead_perlevel', 'item_find_gold_perlevel', 'item_tohit_undead_perlevel', 'item_tohit_demon_perlevel',
  'item_maxhp_percent', 'item_addexperience', 'magic_damage_reduction', 'armorclass_vs_missile', 'armorclass_vs_hth',
  'item_stupidity', 'item_freeze', 'item_slow', 'item_howl', 'item_fractionaltargetac', 'item_damagetargetac',
  'item_undead_tohit', 'item_demon_tohit', 'maxmana', 'item_maxmana_percent', 'item_mana_perlevel', 'manarecoverybonus',
  'item_damagetomana', 'manadrainmindam', 'item_manaafterkill', 'mindamage', 'maxdamage', 'firemindam', 'firemaxdam',
  'lightmindam', 'lightmaxdam', 'coldmindam', 'coldmaxdam', 'magicmindam', 'magicmaxdam',
  // D2R's (HOR-7670): Mosaic's chance for finishing moves to keep their charges.
  'item_charge_noconsume',
  // D2R's (HOR-9458): magic pierce and mastery, and Magic Resist, on its new uniques and Bane's Garments.
  'passive_mag_pierce', 'passive_mag_mastery', 'magicresist',
]);

/** The game's mods whose number is a level (an item's +skills, its oskills and auras, D2's magic and explosive arrows). */
const LEVEL_MOD = /^(allSkills|fireSkills|coldSkills|lightningSkills|skilltab\d+|classskills\d+|skill:.+|oskill:.+|aura:.+|magicArrows|explosiveArrows)$/;

/**
 * The game's mods a temper never raises: a yes/no, light radius (which does nothing), and a chance to cast's or a
 * charge's on a magic item, whose level is in its stat.
 */
const NEVER_MOD = /^(cannotBeFrozen|halfFreeze|knockback|ignoreDefense|preventHeal|restInPeace|lightRadius|proc:.+|charge:.+)$/;

/** Stats better the lower: a negative number is the helping one (-25% to Target Defense, -N to Monster Defense per Hit). */
const LOWER_BETTER = new Set(['item_fractionaltargetac', 'item_damagetargetac']);

/** Stats a box shows as one line, a range's two ends: a temper raises both. */
const PAIRS: readonly (readonly [string, string])[] = [
  ['item_mindamage_percent', 'item_maxdamage_percent'], ['mindamage', 'maxdamage'], ['firemindam', 'firemaxdam'],
  ['lightmindam', 'lightmaxdam'], ['coldmindam', 'coldmaxdam'], ['magicmindam', 'magicmaxdam'], ['poisonmindam', 'poisonmaxdam'],
  ['minDamage', 'maxDamage'], ['fireMinDamage', 'fireMaxDamage'], ['lightningMinDamage', 'lightningMaxDamage'],
  ['coldMinDamage', 'coldMaxDamage'], ['magicMinDamage', 'magicMaxDamage'], ['poisonMinDamage', 'poisonMaxDamage'],
];
const PAIRED = new Map(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]));

/** What a line is, or null when a temper never raises it: by its stat, and its number pointing the way that helps. */
export function lineKind(line: RawLine, stats: boolean): LineKind | null {
  if (line.implicit) return null;
  if (stats) {
    if (LEVEL_FIELD_STATS.has(line.stat)) return (line.level ?? 0) > 0 && line.value > 0 ? 'level' : null;
    if (LEVEL_STATS.has(line.stat)) return line.value > 0 ? 'level' : null;
    if (!AMOUNT_STATS.has(line.stat)) return null;
  } else {
    if (NEVER_MOD.test(line.stat)) return null;
    if (LEVEL_MOD.test(line.stat)) return line.value > 0 ? 'level' : null;
  }
  // A drawback (Andariel's Visage's -30% to Fire Resistance) is never tempered.
  return (LOWER_BETTER.has(line.stat) ? line.value < 0 : line.value > 0) ? 'amount' : null;
}

/**
 * Four stats one roll gives alike, which D2's box words as one line: res-all's "All Resistances +N" and all-stats'
 * "+N to all Attributes" (HOR-6788). A temper raises the four as one affix: by a D2 stat's name, or a mod's.
 */
const WHOLES: { stats: readonly (readonly string[])[]; mods: readonly (readonly string[])[] } = {
  stats: [
    ['fireresist', 'coldresist', 'lightresist', 'poisonresist'],
    ['strength', 'dexterity', 'vitality', 'energy'],
  ],
  mods: [
    ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'],
    ['strength', 'dexterity', 'vitality', 'energy'],
  ],
};

/**
 * The stat a crafted item's recipe line (Item.craft, PackedItem.x; craft.ts) names: an affix line's mod ("a:g118:fireResist",
 * "a:s:strength"), a unique line's or a D2 recipe line's D2 stat ("u:fireresist|", "c:item_knockback|"); none for the
 * socket line.
 */
const recipeStat = (key: string) => (/^[uc]:/.test(key) ? key.slice(2).split('|')[0] : key.startsWith('a:') ? key.slice(key.lastIndexOf(':') + 1) : '');

/**
 * Whether a crafted item of `recipe` may hold a whole of `group` (WHOLES' place): one of its recipe lines laid the four
 * (Tools of the Trade's All Resistances, a:g116), which no other line of the whole's stats may sit beside (craft.ts
 * takes). Four lines of one stat each, Fire, Lightning, Cold and Poison Resistance crafted in a row at one tier, lay
 * four alike side by side too, and joined into one line (HOR-9414: each temper raised all four, the cap counted one).
 * Its recipe names a line for each of its stats then; a whole's own line names one stat and lays four.
 */
function recipeWhole(list: readonly RawLine[], group: number, recipe: readonly string[]): boolean {
  const names = new Set([...WHOLES.stats[group], ...WHOLES.mods[group]]);
  const named = recipe.filter((key) => names.has(recipeStat(key))).length;
  return list.filter((line) => names.has(line.stat)).length > named;
}

/**
 * The places of a whole (WHOLES) starting at `i`: its four stats side by side in any order, alike in value, each one a
 * temper raises, none taken; null where there's none. One roll lays its four together (itemStats.ts rollProps,
 * items.ts pickAffix), so four alike that came from separate rolls apart don't join; nor do a crafted item's four from
 * its recipe's separate lines (`recipe`, recipeWhole: HOR-9414).
 */
function wholeAt(list: readonly RawLine[], i: number, stats: boolean, taken: ReadonlySet<number>, recipe?: readonly string[]): number[] | null {
  const groups = stats ? WHOLES.stats : WHOLES.mods;
  const group = groups.findIndex((g) => g.includes(list[i].stat));
  const whole = groups[group];
  if (!whole || i + whole.length > list.length) return null;
  if (recipe && !recipeWhole(list, group, recipe)) return null;
  const at = whole.map((_, k) => i + k);
  const four = at.map((k) => list[k]);
  if (at.some((k) => taken.has(k)) || new Set(four.map((l) => l.stat)).size !== whole.length) return null;
  if (!four.every((l) => whole.includes(l.stat) && l.value === four[0].value && lineKind(l, stats) === 'amount')) return null;
  return at;
}

/**
 * What a D2 stat list's amount line sums with in its box (items.ts describeStats sums alike stats): its stats and their
 * params, or null for one that sums with nothing (a level's, or a proc's, which keeps its own skill level).
 */
function boxSum(list: readonly RawLine[], line: TemperLine): string | null {
  if (line.kind !== 'amount') return null;
  const parts = line.at.map((k) => list[k] as RawLine & { param?: number });
  if (parts.some((p) => p.level !== undefined)) return null;
  return [...new Set(parts.map((p) => `${p.stat}:${p.param ?? ''}`))].sort().join('+');
}

/**
 * A runeword's automagic mods (items.ts AUTOMAGIC) by the D2 stats their box sums them with (items.ts automagicStats,
 * describeStats): an auric shield's Enhanced Damage, Attack Rating and resistances, an orb's life and mana. Each the one
 * mod its stats make (itemStats.ts statMods, held by tests/forgeRunewordAutomagicOneLine.test.ts). A level's (an
 * Amazon's skill tab) and a voodoo head's poison, worded by its length, are left apart.
 */
export const AUTOMAGIC_SUMS: Readonly<Record<string, readonly string[]>> = {
  enhancedDamage: ['item_maxdamage_percent', 'item_mindamage_percent'],
  attackRatingPoints: ['tohit'],
  life: ['maxhp'],
  mana: ['maxmana'],
  fireResist: ['fireresist'],
  coldResist: ['coldresist'],
  lightningResist: ['lightresist'],
  poisonResist: ['poisonresist'],
};

/** What a mod list's amount line sums with among a runeword's D2 stats (boxSum's words), or null for none. */
function autoSum(list: readonly RawLine[], line: TemperLine): string | null {
  if (line.kind !== 'amount') return null;
  const stats = line.at.map((k) => AUTOMAGIC_SUMS[list[k].stat]);
  if (stats.some((s) => !s)) return null;
  return [...new Set(stats.flat().map((stat) => `${stat}:`))].sort().join('+');
}

/**
 * An item's temper lines over its D2 stats (`stats`, keys "s<i>"), where it has them, then its mods (keys "m<i>"), as
 * temperLines reads each list. A mod line its box sums into a D2 stat line, all of it (a runeword's automagic: Phoenix's
 * +352% Enhanced Damage and its Paladin shield's +40% read "+392%"), is that line's (TemperLine.mods; HOR-9415, the
 * owner, 14 Dec: "(a)"): a temper raises each part by 40% of its own roll, so the box line by 40% of what it shows, and
 * the cap counts it once. A mod that sums with part of a line (an auric shield's All Resistances beside Spirit's own
 * three) stays its own, as its box words it apart. Every build before HOR-9415 read the two lists apart.
 */
export function joinedLines(stats: readonly RawLine[] | undefined, mods: readonly RawLine[], recipe?: readonly string[]): TemperLine[] {
  const modLines = temperLines(mods, false);
  if (!stats) return modLines;
  const statLines = temperLines(stats, true, recipe);
  const sums = new Map<string, TemperLine>();
  for (const line of statLines) {
    const sum = boxSum(stats, line);
    if (sum !== null && !sums.has(sum)) sums.set(sum, line);
  }
  const out = [...statLines];
  for (const line of modLines) {
    const sum = autoSum(mods, line);
    const into = sum === null ? undefined : sums.get(sum);
    if (into) into.mods = [...(into.mods ?? []), ...line.at];
    else out.push(line);
  }
  return out;
}

/**
 * The lines a temper can raise, in the list's order, each alike for the pick: a D2 stat list's (`stats`, keys "s<i>")
 * or a mod list's (keys "m<i>"). A range's two ends are one line, keyed by the first; so are a whole's four
 * (All Resistances, all Attributes: HOR-6788, the owner, 8 Nov), keyed by its first. In a D2 stat list, lines its box
 * sums into one (a runeword's own and its runes': Chains of Honor's All Resistances +50 and its Um's +15, Infinity's two
 * Ber runes' Crushing Blow) are one line too, keyed by the first (HOR-8275): a temper raises each by 40% of its own
 * roll, so the box line by 40% of what it shows.
 */
export function temperLines(list: readonly RawLine[], stats: boolean, recipe?: readonly string[]): TemperLine[] {
  const lines = ownLines(list, stats, recipe);
  if (!stats) return lines;
  const first = new Map<string, TemperLine>();
  const out: TemperLine[] = [];
  for (const line of lines) {
    const sum = boxSum(list, line);
    const into = sum === null ? undefined : first.get(sum);
    if (!into) {
      if (sum !== null) first.set(sum, line);
      out.push(line);
      continue;
    }
    into.at.push(...line.at);
    into.rolls = (into.rolls ?? 1) + 1;
  }
  return out;
}

/** temperLines' lines before a D2 stat list's summed ones join (HOR-8275): one a roll. */
function ownLines(list: readonly RawLine[], stats: boolean, recipe?: readonly string[]): TemperLine[] {
  const prefix = stats ? 's' : 'm';
  const taken = new Set<number>();
  const lines: TemperLine[] = [];
  list.forEach((line, i) => {
    if (taken.has(i)) return;
    const kind = lineKind(line, stats);
    if (!kind) return;
    const whole = wholeAt(list, i, stats, taken, recipe);
    if (whole) {
      whole.forEach((k) => taken.add(k));
      lines.push({ key: `${prefix}${i}`, kind, at: whole });
      return;
    }
    const other = PAIRED.get(line.stat);
    const j = other === undefined ? -1 : list.findIndex((l, k) => k > i && !taken.has(k) && l.stat === other);
    const at = j < 0 ? [i] : [i, j];
    at.forEach((k) => taken.add(k));
    lines.push({ key: `${prefix}${i}`, kind, at });
  });
  return lines;
}

/** A line raised by `count` tempers: a level by `count`, an amount by TEMPER_STEP of its roll each (at least 1 a whole number). */
export function raisedLine<T extends RawLine>(line: T, kind: LineKind, count: number): T {
  if (count <= 0) return line;
  if (kind === 'level') return LEVEL_FIELD_STATS.has(line.stat) ? { ...line, level: (line.level ?? 0) + count } : { ...line, value: line.value + count };
  const size = Math.abs(line.value) * TEMPER_STEP;
  const step = Number.isInteger(line.value) ? Math.max(1, Math.round(size)) : size;
  return { ...line, value: line.value + Math.sign(line.value) * step * count };
}

/**
 * `forge`'s tempers by the line holding them (`lines`' keys): a temper held on one of a whole's four (one stat of All
 * Resistances or all Attributes, before HOR-6788 made the four one line) counts on the whole, as the owner chose on
 * 8 Nov ("fold into the whole line"); so does one held on a part of a line its box sums (a runeword's rune's, before
 * HOR-8275), and one held on a runeword's automagic its box sums into a D2 stat line (HOR-9415: Phoenix's Paladin
 * shield's Enhanced Damage, m1, on its own s0). The item's stored Forge state keeps its keys as they were, the service's
 * alike; only how they're read changes. A key on no line stays as it is.
 */
export function heldByLine(lines: readonly TemperLine[], forge: ForgeState | undefined): Record<string, number> {
  const owner = new Map<string, string>();
  for (const line of lines) {
    for (const at of line.at) owner.set(`${line.key[0]}${at}`, line.key);
    for (const at of line.mods ?? []) owner.set(`m${at}`, line.key);
  }
  const held: Record<string, number> = {};
  for (const [key, n] of Object.entries(forge?.t ?? {})) {
    if (n <= 0) continue;
    const to = owner.get(key) ?? key;
    held[to] = Math.min((held[to] ?? 0) + n, MOST_ON_A_LINE);
  }
  return held;
}

/** `list` with `forge`'s tempers on its lines (temperLines' keys with `prefix`), a copy; the same list with none. */
export function temperedList<T extends RawLine>(list: readonly T[], stats: boolean, forge: ForgeState | undefined, recipe?: readonly string[]): T[] {
  const prefix = stats ? 's' : 'm';
  if (!Object.entries(forge?.t ?? {}).some(([key, n]) => key.startsWith(prefix) && n > 0)) return [...list];
  const out = [...list];
  const found = temperLines(list, stats, recipe);
  const lines = new Map(found.map((line) => [line.key, line]));
  const held = Object.entries(heldByLine(found, forge)).filter(([key]) => key.startsWith(prefix));
  for (const [key, n] of held) {
    const line = lines.get(key);
    if (line) for (const at of line.at) out[at] = raisedLine(list[at], line.kind, n);
  }
  return out;
}

/**
 * An item's D2 stats and mods with `forge`'s tempers on (joinedLines' lines), copies: a D2 stat line its automagic sums
 * into raises both (HOR-9415), each part by TEMPER_STEP of its own roll. The lists as they are with none.
 */
export function temperedLists<S extends RawLine, M extends RawLine>(stats: readonly S[], mods: readonly M[], forge: ForgeState | undefined, recipe?: readonly string[]): { stats: S[]; mods: M[] } {
  const out = { stats: [...stats], mods: [...mods] };
  if (!heldTempers(forge)) return out;
  const lines = joinedLines(stats, mods, recipe);
  const held = heldByLine(lines, forge);
  for (const line of lines) {
    const n = held[line.key] ?? 0;
    if (!n) continue;
    if (line.key[0] === 's') for (const at of line.at) out.stats[at] = raisedLine(stats[at], line.kind, n);
    else for (const at of line.at) out.mods[at] = raisedLine(mods[at], line.kind, n);
    for (const at of line.mods ?? []) out.mods[at] = raisedLine(mods[at], line.kind, n);
  }
  return out;
}

/** A temper's outcome from two draws in [0, 1): the line it raised, or null when it didn't take. */
export function temperDraw(lines: readonly TemperLine[], held: number, take: number, pick: number): TemperLine | null {
  if (!lines.length || take >= temperChance(held)) return null;
  return lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))];
}

/** `forge` with one more temper on `key`. */
export function withTemper(forge: ForgeState | undefined, key: string): ForgeState {
  const t = { ...forge?.t };
  t[key] = Math.min((t[key] ?? 0) + 1, MOST_ON_A_LINE);
  return { ...forge, t };
}

/** `forge` with one temper off `key` (Undo, HOR-7782): its line gone where it held one. */
export function withoutTemper(forge: ForgeState | undefined, key: string): ForgeState {
  const { t: old, ...rest } = forge ?? {};
  const t = { ...old };
  if ((t[key] ?? 0) > 1) t[key]--;
  else delete t[key];
  return Object.keys(t).length ? { ...rest, t } : rest;
}

/**
 * `forge` cleaned: every temper off and the Hellforge's marks with them (`hf`, `g`), the upgrade as it was. The item is
 * as it rolled, so one that had doubled goes to the Hellforge again at its cap (HOR-9247, the owner, 8 Dec); Clean kept
 * both marks until then, a doubled item closed for good (HOR-9015).
 */
export function cleaned(forge: ForgeState | undefined): ForgeState {
  const { t: _t, hf: _hf, g: _g, ...rest } = forge ?? {};
  return rest;
}

/** Whether the Forge takes an item of type `type`: worn gear of every rarity, never a charm, jewel, essence or quest item (the owner, 4 Nov). */
export const FORGEABLE = (type: string) => type !== 'charm' && type !== 'jewel' && type !== 'essence' && type !== 'quest';

/** An item as the leaderboard's record packs it (pack.ts PackedItem): its D2 stats, and its mods with their flags. */
interface PackedLines {
  /** Its type: the Forge takes no charm, jewel, essence or quest item. */
  t: string;
  s?: readonly (readonly [string, number, number?, number?])[];
  m?: readonly (readonly [string, number, number?, number?])[];
  /** A crafted item's recipe (pack.ts PackedItem.x): its lines' keys, which a whole of its D2 stats reads (HOR-9414). */
  x?: readonly [readonly (readonly [string, number])[], number];
}

/** A packed crafted item's recipe keys (its `x`), which temperLines reads; none on any other item. */
export const packedRecipe = (item: { x?: readonly [readonly (readonly [string, number])[], number] }) => item.x?.[0].map(([key]) => key);

/**
 * The lines a temper can raise on a packed item, keyed as the game keys them (game/forge.ts itemTemperLines), a
 * runeword's automagic in the D2 stat line its box sums it into (joinedLines, HOR-9415); `before` as every build before
 * HOR-9414 and HOR-9415 read them: a crafted item's four single resistances side by side one line, a runeword's D2
 * stats and mods apart. An item is one or the other, never both, so `before` reads each as it was.
 */
export function packedTemperLines(item: PackedLines, before = false): TemperLine[] {
  if (!FORGEABLE(item.t)) return [];
  const stats = (item.s ?? []).map(([stat, value, , level]): RawLine => ({ stat, value, ...(level !== undefined && { level }) }));
  const mods = (item.m ?? []).map(([stat, value, flags = 0]): RawLine => ({ stat, value, ...(flags & 1 && { implicit: true }) }));
  if (before) return [...(item.s ? temperLines(stats, true) : []), ...temperLines(mods, false)];
  return joinedLines(item.s ? stats : undefined, mods, packedRecipe(item));
}

/** The lines a packed item's cap counts (capLineCount), as the game counts an item's (game/forge.ts itemCapLines); `before` as read before HOR-9414 and HOR-9415. */
export function packedCapLines(item: PackedLines & { r?: string }, before = false): number {
  const rarity: LbRarity = item.r === 'c' ? 'crafted' : 'normal';
  return capLineCount(packedTemperLines(item, before), rarity, (item.x?.[0] ?? []).map(([key]) => key), (item.s ?? []).map(([stat]) => stat));
}

/** A service of Charsi's Forge: a temper, Undo last temper (HOR-7782), a clean, the Hellforge, an upgrade. */
export type ForgeAct = 'temper' | 'undo' | 'clean' | 'hellforge' | 'upgrade';
/** Her services, as an online save action names them (src/game/online/actionCheck.ts, HOR-7092). */
export const FORGE_ACTS: readonly ForgeAct[] = ['temper', 'undo', 'clean', 'hellforge', 'upgrade'];

/**
 * The rarities Upgrade takes (the owner, 5 Nov: "limit the stronger base for runewords and blue/yellow items. not
 * unique and sets, as those are predefined"): a magic, rare or runeword item; never a unique or a set item (nor a normal one, which the game never drops).
 */
export const upgradeTakes = (rarity: LbRarity) => rarity === 'magic' || rarity === 'rare' || rarity === 'runeword' || rarity === 'crafted';

/**
 * Upgrade's price for an item of `rarity` on `base` (the one it dropped on) with `forge`: UPGRADE_COSTS' to exceptional
 * or to elite, by the base it goes to; null where there's none to go to (an elite, a ring, an amulet, a base with no
 * chain) or its rarity keeps its base (upgradeTakes).
 */
export function upgradeCost(base: string, forge: ForgeState | undefined, rarity: LbRarity): number | null {
  if (!upgradeTakes(rarity)) return null;
  const tier = baseTier(base);
  if (tier === null) return null;
  const to = tier + (forge?.up ?? 0) + 1;
  return to > 2 ? null : UPGRADE_COSTS[to - 1];
}

/** What a try did, or why the Forge refused it (its essence kept). */
export type ForgeTry =
  | { outcome: 'took' | 'undone'; line: string; forge: ForgeState }
  | { outcome: 'missed' | 'cleaned' | 'upgraded'; forge: ForgeState }
  | { outcome: HellforgeOutcome; forge: ForgeState }
  | { refused: ForgeRefusal };

/** Why the Forge refuses a try, its essence kept. */
export type ForgeRefusal = 'no_lines' | 'magic' | 'full' | 'nothing' | 'not_yet' | 'used' | 'no_upgrade' | 'no_undo';

/**
 * A try of `act` on an item with `lines` and `forge`, from the service's draws in [0, 1): `take` and `pick` a temper's,
 * `fate` the Hellforge's; `last` the line its last try raised, which Undo takes back. Refused, with nothing spent: a
 * temper with no line to raise or on an item at its cap (temperCap), an Undo with no temper that just took, a clean
 * with nothing to clean, the Hellforge before the item's cap or while it holds its god tier's doubling (`used`; after a
 * brick it waits for the cap again, HOR-9015, and after a Clean too, HOR-9247). `capLines` the lines its cap counts
 * (capLineCount: a crafted item's socket line and Cannot Be Frozen too, HOR-9024), its temper lines' count by default;
 * `oldCapLines` as counted before HOR-9415, for the doubling it holds (hellforgeDone).
 */
export function forgeTry(act: ForgeAct, lines: readonly TemperLine[], forge: ForgeState | undefined, draws: { take: number; pick: number; fate: number }, base = '', rarity: LbRarity = 'normal', last?: LastTemper, capLines = temperLineCount(lines), oldCapLines = capLines): ForgeTry {
  // Upgrade (HOR-6256): one base up, every line and temper kept; nothing rolled.
  if (act === 'upgrade') return upgradeCost(base, forge, rarity) === null ? { refused: 'no_upgrade' } : { outcome: 'upgraded', forge: { ...forge, up: (forge?.up ?? 0) + 1 } };
  if (act === 'clean') return heldTempers(forge) ? { outcome: 'cleaned', forge: cleaned(forge) } : { refused: 'nothing' };
  // Undo (HOR-7782): the temper the last try landed, taken back; nothing rolled.
  if (act === 'undo') return last && (forge?.t?.[last] ?? 0) > 0 ? { outcome: 'undone', line: last, forge: withoutTemper(forge, last) } : { refused: 'no_undo' };
  if (act === 'hellforge') {
    if (hellforgeDone(forge, capLines, oldCapLines)) return { refused: 'used' };
    if (!hellforgeOpen(forge, capLines, oldCapLines)) return { refused: 'not_yet' };
    const outcome = hellforgeOutcome(draws.fate);
    return { outcome, forge: hellforged(forge, outcome) };
  }
  if (!lines.length) return { refused: 'no_lines' };
  // Never a magic item (the owner, 5 Nov, HOR-6743: "remove the possibility to temper blue items"): Upgrade still is.
  if (temperRefused(rarity)) return { refused: 'magic' };
  if (temperFull(forge, capLines)) return { refused: 'full' };
  const line = temperDraw(lines, heldTempers(forge), draws.take, draws.pick);
  return line ? { outcome: 'took', line: line.key, forge: withTemper(forge, line.key) } : { outcome: 'missed', forge: { ...forge } };
}

/**
 * An item's Forge state as the rules since HOR-6667 reach it, or null when it already is: TEMPER_MOST tempers or fewer,
 * or twice that with its one Hellforge used (`hf`). One tempered past the cap before them (20261105.1) keeps
 * TEMPER_MOST, or twice that with its Hellforge counted used where it held as many (what one god tier gives), each line
 * its share (largest remainders, then the line holding more, then the key): tempers keep no order, so "its first 10"
 * can't be told. Its upgrade stays.
 */
export function cappedTempers(forge: ForgeState | undefined): ForgeState | null {
  const entries = Object.entries(forge?.t ?? {});
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total <= (forge?.hf ? 2 * TEMPER_MOST : TEMPER_MOST)) return null;
  const doubled = total >= 2 * TEMPER_MOST;
  const keep = doubled ? 2 * TEMPER_MOST : TEMPER_MOST;
  const { t: _t, ...rest } = forge!;
  return { ...rest, t: shareOf(entries, keep), ...((doubled || forge!.hf) && { hf: 1 as const }) };
}

/**
 * `keep` tempers shared among `entries`' lines as they held them (largest remainders, then the line holding more, then
 * the key): tempers keep no order, so which ones came first can't be told.
 */
function shareOf(entries: readonly [string, number][], keep: number): Record<string, number> {
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  const shares = entries.map(([key, n]) => ({ key, n, whole: Math.floor((n * keep) / total), part: (n * keep) % total }));
  let left = keep - shares.reduce((sum, s) => sum + s.whole, 0);
  for (const s of [...shares].sort((a, b) => b.part - a.part || b.n - a.n || (a.key < b.key ? -1 : 1))) {
    if (left <= 0) break;
    s.whole++;
    left--;
  }
  return Object.fromEntries(shares.filter((s) => s.whole > 0).map((s) => [s.key, s.whole]));
}

/**
 * The essences tempers held from `from` down to `to` (from > to) cost on average (HOR-7782's refund): the h-th temper's
 * 1 + h/4 tries (1 / temperChance(h)) at 1 essence a try, summed and rounded up. 10 down to 6: 2.5 + 2.75 + 3 + 3.25,
 * 12.
 */
export function temperRefund(from: number, to: number): number {
  let sum = 0;
  for (let h = Math.max(0, to); h < from; h++) sum += 1 + h / 4;
  return sum > 0 ? Math.ceil(sum - 1e-9) : 0;
}

/**
 * An item's Forge state brought to its own cap (HOR-7782, the owner, 12 Nov: "trim and refund"), and the essences the
 * trimmed tempers are owed back, or null when it already holds no more than the rules give it. First the cap of
 * HOR-6667 (cappedTempers, no refund: the owner's call then). Then an item past its cap (temperCap of its `lineCount`
 * lines) is trimmed to it, or to twice it where its Hellforge went god tier, each line its share (shareOf). A god tier
 * stands where its Hellforge is used and it holds more than its cap: 20 or more (the rules before, one doubling of 10),
 * or twice its cap exactly (one the rules reach now). The refund counts the tempers trimmed as tempered (temperRefund):
 * a god tier's before its doubling, 20 down to 12 on a 3-line item the tempers held 6 to 9. A state the rules reach is
 * never trimmed, so it happens once. Its upgrade and head stay. `oldCount`: the lines its cap counted as read before
 * HOR-9414 (a crafted item's four single resistances one line), twice whose cap a god tier doubled then holds: 12 on
 * a crafted item of 6 lines then read as 3, under twice its cap now (20), never trimmed. Or more lines than now, a
 * runeword's automagic apart from the D2 stat line its box sums it into (HOR-9415): a state the old cap gave, or twice
 * it, is kept, the larger cap of the two read.
 */
export function trimmedTempers(forge: ForgeState | undefined, lineCount: number, oldCount = lineCount): { forge: ForgeState; refund: number } | null {
  const before = cappedTempers(forge);
  const state = before ?? forge;
  const total = heldTempers(state);
  const cap = Math.max(temperCap(lineCount), temperCap(oldCount));
  const god = !!state?.hf && total > cap && (total >= 2 * TEMPER_MOST || [lineCount, oldCount].some((n) => total === 2 * temperCap(n)));
  const keep = god ? 2 * cap : cap;
  if (total <= keep) return before ? { forge: before, refund: 0 } : null;
  const refund = god ? temperRefund(Math.floor(total / 2), cap) : temperRefund(total, cap);
  const { t: _t, ...rest } = state!;
  const t = keep > 0 ? shareOf(Object.entries(state!.t ?? {}), keep) : {};
  return { forge: Object.keys(t).length ? { ...rest, t } : rest, refund };
}

/** The most tempers one line holds that a save or a record may say: far past any a player reaches, at 1% a try. */
export const MOST_ON_A_LINE = 100_000;

/**
 * An item's Forge state as a save or a record holds it, checked: its tempers by line key (s<i> or m<i>, each a whole
 * number from 1), its upgrade (1 or 2 bases up), Hellforged (1), its god tier (1), the service's head. Null when
 * it isn't one; an empty one is {}.
 */
export function readForge(raw: unknown): ForgeState | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { t, up, hf, g, h, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length) return null;
  const out: ForgeState = {};
  if (t !== undefined) {
    if (typeof t !== 'object' || t === null || Array.isArray(t)) return null;
    const entries = Object.entries(t);
    if (entries.length > 64) return null;
    for (const [key, n] of entries) if (!/^[sm]\d{1,3}$/.test(key) || !Number.isInteger(n) || (n as number) < 1 || (n as number) > MOST_ON_A_LINE) return null;
    if (entries.length) out.t = Object.fromEntries(entries) as Record<string, number>;
  }
  if (up !== undefined) {
    if (up !== 1 && up !== 2) return null;
    out.up = up;
  }
  if (hf !== undefined) {
    if (hf !== 1) return null;
    out.hf = 1;
  }
  if (g !== undefined) {
    if (g !== 1) return null;
    out.g = 1;
  }
  if (h !== undefined) {
    if (typeof h !== 'string' || !/^[0-9a-f]{16,64}$/.test(h)) return null;
    out.h = h;
  }
  return out;
}
