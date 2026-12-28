// Uniques' D2 properties (HOR-164): rolled from uniqueitems.txt's ranges, worded as D2's item description words them,
// and turned into this game's stats. Set items' the same way (HOR-174), with their green bonuses and their sets'. The tables come from public/d2/itemstats.json (tools/item-stats.ts); without
// them a unique has only its base's own stat.
import { OWN_UNIQUES } from './ownUniques.ts';
import type { ClassName } from './classes/kit.ts';
import { classSkillStat, treeStat, type SkillPage } from './classes/trees.ts';
import { GEAR_AURAS, GEAR_ONLY_SKILLS, GEAR_PASSIVES, procLine, runCharges } from './gearHooks.ts';
import { charmCeilings, charmShapes, jewelCeilings, jewelShapes, modCeilings, runewordDefs, type Mod, type StatId } from './items.ts';
import { SKILLS } from './skills.ts';
import type { D2rLimits, ItemTables } from '../leaderboard/rolls.ts';
import { as114Row, D2R_ROWS, otherInstallRow } from '../leaderboard/d2rRows.ts';
import { CLASS_PASSIVES } from './classes/index.ts';
import { simRandom } from './simRandom.ts';
import { installedClasses, warlockInstalled, warlockPoolsAside } from './classes/warlockInstalled.ts';
import { WARLOCK_TAB_PROPS } from './d2rItems.ts';

/** One of an item's D2 stats (itemstatcost.txt): Nagelring's item_magicbonus 23, a charge's skill and level. */
export interface ItemStat {
  stat: string;
  value: number;
  /** The stat's param: a skill's Id, a skill tab, a class, an element. */
  param?: number;
  /** A proc's or a charge's skill level. */
  level?: number;
}

interface PropStat {
  stat: string;
  func: number;
  val?: number;
}

interface Prop {
  stats: PropStat[];
  min: number;
  max: number;
  par?: number;
  /** D2R's propertygroups.txt ParMax (HOR-9495): the param is rolled too, from par to it. */
  parMax?: number;
}

/** itemstatcost.txt's description columns, strings looked up. */
interface StatDesc {
  priority: number;
  func: number;
  val: number;
  pos: string;
  neg: string;
  str2: string;
  group?: number;
  shift?: number;
}

interface SkillInfo {
  name: string;
  skill: string;
  cls?: string;
  reqlevel: number;
  maxlvl: number;
}

export interface BaseInfo {
  /** armor.txt minac-maxac. */
  defense?: [number, number];
  str?: number;
  dex?: number;
  level?: number;
  /** armor.txt block: a shield's Chance to Block before its wearer's class's (blockFactor). */
  block?: number;
  /**
   * HOR-180: the most sockets it takes at item levels 1-25, 26-40 and 41 on (gemsockets, as itemtypes.txt's MaxSock1,
   * MaxSock25 and MaxSock40 cap it, D2R's MaxSockets1-3: HOR-4274); absent for a base with none.
   */
  sockets?: [number, number, number];
  /**
   * HOR-4922: no durability (weapons.txt nodurability, or none to lose): bows, crossbows and the Phase Blade, which D2
   * never makes ethereal; absent from an extraction older than it.
   */
  noDurability?: true;
}

/** A runeword's row (runes.txt, HOR-180): its D2 name, as its string reads, and its own properties. */
export interface RunewordRow {
  name: string;
  props: Prop[];
  /** HOR-5632: properties.txt's indestruct, which sets no stat; absent from an extraction older than it. */
  indestructible?: true;
}

/** What a rune adds in a socket (gems.txt, HOR-180), by what it's in: a weapon, a helm or body armour, a shield. */
export interface RuneRow {
  weapon: Prop[];
  helm: Prop[];
  shield: Prop[];
}

/** A set item's row (setitems.txt, HOR-174): its own properties, as a unique's, and its green bonuses. */
export interface SetItemRow {
  level: number;
  props: Prop[];
  /** aprop1-5: what each place adds while it's on (its a and b properties). */
  bonus?: Prop[][];
  /** add func: a place is on with that many more of its set worn (count), or with that piece of it worn (item). */
  bonusBy?: 'count' | 'item';
  /** HOR-5632: properties.txt's indestruct, which sets no stat; absent from an extraction older than it. */
  indestructible?: true;
  /**
   * HOR-5125: add func 0's aprop1-5 (Trang-Oul's Claws, Civerb's Cudgel), which D2 1.14d applies with the item's own
   * properties, always on; absent from an extraction older than it.
   */
  alwaysOn?: Prop[];
  /** colors.txt codes: its tint in the inventory and on the hero (chrtransform). */
  invColor?: string;
  color?: string;
}

/** A set's own bonuses (sets.txt, HOR-174): with 2, 3, 4 and 5 of it worn, then the whole set's. */
export interface SetRow {
  partial: Prop[][];
  full: Prop[];
}

export interface ItemStatData {
  /** HOR-5632's indestructible: properties.txt's indestruct, which sets no stat; absent from an extraction older than it. */
  uniques: Record<string, { level: number; props: Prop[]; indestructible?: true }>;
  /** HOR-174's; absent from an extraction older than it, when set items drop with their base's stat alone. */
  setItems?: Record<string, SetItemRow>;
  sets?: Record<string, SetRow>;
  /** HOR-180's; absent from an extraction older than it, when no runeword drops. */
  runewords?: Record<string, RunewordRow>;
  runes?: Record<string, RuneRow>;
  /** Why an extraction has no runewords, though as new as HOR-180 (HOR-4432): its runes.txt read none, or no base takes a socket. */
  runewordsOff?: string;
  stats: Record<string, StatDesc>;
  groups: Record<string, Omit<StatDesc, 'priority' | 'group' | 'shift'>>;
  skills: Record<string, SkillInfo>;
  /** charstats.txt, in D2's class order. */
  classes: { code: string; allSkills: string; tabs: [string, string, string]; only: string; blockFactor?: number }[];
  /** HOR-5878's: itemtypes.txt StaffMods, each type's class code; absent from an extraction older than it. */
  staffMods?: Record<string, string>;
  /** HOR-5878's: each StaffMods class's skills in skills.txt's order (staffSkills). */
  classSkills?: Record<string, StaffSkill[]>;
  bases: Record<string, BaseInfo>;
  strings: Record<string, string>;
  /** itemratio.txt (HOR-973); absent from an extraction older than it, when ITEM_RATIOS_114 stand in. */
  itemRatio?: ItemRatio[];
  /**
   * HOR-1367: magicprefix.txt's and magicsuffix.txt's charm rows as the tables have them, for tests/charmAffixes.test.ts
   * alone (the game rolls items.ts's transcription); absent from an extraction older than it.
   */
  charmAffixes?: TableCharmAffix[];
  /** HOR-4663: the jewels' rows the same way (itype jewl), for tests/jewelAffixes.test.ts alone; absent from an extraction older than it. */
  jewelAffixes?: TableCharmAffix[];
}

/** One charm affix row of the tables (tools/item-stats.ts): its columns, and its mods' codes and numbers. */
export interface TableCharmAffix {
  kind: 'prefix' | 'suffix';
  name: string;
  itype: string;
  level: number;
  maxLevel: number;
  req: number;
  frequency: number;
  group: number;
  rare: boolean;
  mods: { code: string; param?: string; min: number; max: number }[];
}

/** One quality's columns of an itemratio.txt row: Unique, UniqueDivisor and UniqueMin, say. */
export interface QualityRatio {
  ratio: number;
  divisor: number;
  min: number;
}

/**
 * An itemratio.txt row (HOR-973): the chances of each quality D2 rolls an item at, for the bases of one kind. Version 0
 * is classic Diablo II's and 1 Lord of Destruction's; Uber its exceptional and elite bases; Class Specific a class's own.
 */
export interface ItemRatio {
  version: number;
  uber: boolean;
  classSpecific: boolean;
  unique: QualityRatio;
  set: QualityRatio;
  rare: QualityRatio;
  magic: QualityRatio;
}

const ratio = (version: number, uber: boolean, classSpecific: boolean, ...n: number[]): ItemRatio => {
  const at = (i: number): QualityRatio => ({ ratio: n[i], divisor: n[i + 1], min: n[i + 2] });
  return { version, uber, classSpecific, unique: at(0), rare: at(3), set: at(6), magic: at(9) };
};
/**
 * D2 1.14's itemratio.txt, for an extraction from before HOR-973 (and a test without the tables): Unique, Rare, Set and
 * Magic, each its ratio, divisor and min, in the table's column order.
 */
export const ITEM_RATIOS_114: ItemRatio[] = [
  ratio(0, false, false, 400, 2, 6400, 160, 3, 3200, 125, 6, 5600, 30, 16, 192),
  ratio(0, true, false, 240, 2, 6400, 96, 3, 3200, 96, 6, 5600, 3, 100, 192),
  ratio(1, false, false, 400, 1, 6400, 100, 2, 3200, 160, 2, 5600, 34, 3, 192),
  ratio(1, true, false, 400, 1, 6400, 100, 2, 3200, 160, 2, 5600, 34, 3, 192),
  ratio(1, false, true, 240, 3, 6400, 80, 3, 3200, 120, 3, 5600, 17, 6, 192),
  ratio(1, true, true, 240, 3, 6400, 80, 3, 3200, 120, 3, 5600, 17, 6, 192),
];

let data: ItemStatData | null = null;

/**
 * 1.14's itemstatcost.txt descfunc and descval for the stats Diablo II: Resurrected rewrote and the extraction doesn't
 * pin back (tools/casc/pins.ts STAT_WORDING), by D2R 3.x's tables against 1.14's (HOR-2104). D2R words each through its
 * descfunc 19, a string with the value in it, but keeps 1.14's string, which has no place for one: an extraction from
 * D2R read Ghoulhide's "Damage to Undead" and Hawkmail's "to Maximum Cold Resist" with no number. The game puts 1.14's
 * back as it takes the tables, so a D2R player's extraction reads right without extracting again (a pin would move
 * every part's fingerprint, tools/extract-parts.ts); a 1.14 extraction has these already.
 */
export const D2R_REWORDED: Record<string, { func: number; val: number }> = {
  maxcoldresist: { func: 4, val: 1 },
  armorclass_vs_hth: { func: 1, val: 1 },
  item_maxhp_percent: { func: 2, val: 2 },
  item_addexperience: { func: 4, val: 1 },
  passive_cold_pierce: { func: 20, val: 1 },
  item_tohit_perlevel: { func: 6, val: 1 },
  item_tohit_undead_perlevel: { func: 6, val: 1 },
  item_tohit_demon_perlevel: { func: 6, val: 1 },
  item_strength_perlevel: { func: 6, val: 1 },
  item_dexterity_perlevel: { func: 6, val: 1 },
  item_stamina_perlevel: { func: 6, val: 1 },
  item_absorb_cold_perlevel: { func: 6, val: 1 },
  item_find_gold_perlevel: { func: 7, val: 1 },
  item_damage_undead_perlevel: { func: 8, val: 1 },
  item_maxdamage_percent_perlevel: { func: 8, val: 1 },
  // Tomb Reaver's descfunc 23 doesn't read its descval; 1.14's all the same.
  item_reanimate: { func: 23, val: 1 },
  // HOR-174: the per-level stats only set items carry, worded as 1.14 words every per-level stat (descfunc 6, the
  // value first) where D2R's descfunc 19 has no place for it.
  item_fire_damagemax_perlevel: { func: 6, val: 1 },
  item_cold_damagemax_perlevel: { func: 6, val: 1 },
  item_ltng_damagemax_perlevel: { func: 6, val: 1 },
  item_regenstamina_perlevel: { func: 6, val: 1 },
  // HOR-5679: Oath's, Spirit's and Crescent Moon's, the sibling of the three absorbs pins.ts puts back; "+N Magic Absorb".
  item_absorbmagic: { func: 1, val: 1 },
  // HOR-6442: Bramble's and Trang-Oul's Claws', the sibling of the three masteries pins.ts puts back; "+N% to Poison
  // Skill Damage".
  passive_pois_mastery: { func: 4, val: 1 },
};

/**
 * The uniques' and set items' rows and the bases' defense, as the leaderboard's rolls read them (src/leaderboard/rolls.ts);
 * null without the tables.
 */
export function itemTables(): ItemTables | null {
  return (
    data && {
      uniques: data.uniques,
      bases: data.bases,
      ...(data.setItems && { setItems: data.setItems }),
      ...(data.runewords && data.runes && { runewords: data.runewords, runes: data.runes }),
      ...(warlockInstalled && { d2r: d2rLimitsOf(data) }),
    }
  );
}

/**
 * A game with D2R's Warlock's own roll limits (HOR-4429, rolls.ts D2rLimits): items.ts's ceilings and shapes with the
 * Warlock's affixes in the pools, and its runewords with the Warlock's. The leaderboard's checks hold such a game's
 * items to them, never to the classic ones. items.ts imports this module too: called only once both have loaded.
 * Worked out once a set of tables (the affix pools are read as they load).
 */
let d2rLimitsFor: { tables: object; limits: D2rLimits } | null = null;
function d2rLimitsOf(tables: object): D2rLimits {
  if (d2rLimitsFor?.tables !== tables) {
    const limits = { mods: modCeilings(), charms: charmCeilings(), charmShapes: charmShapes(), jewels: jewelCeilings(), jewelShapes: jewelShapes(), runewords: runewordDefs() };
    d2rLimitsFor = { tables, limits };
  }
  return d2rLimitsFor.limits;
}

/**
 * Takes the tables itemstats.json holds; null (not extracted) leaves uniques with their base's stat alone. The rows
 * D2R's tables roll otherwise than 1.14d's (HOR-4810, d2rRows.ts: Bul-Kathos' Sacred Charge, Naj's Circlet, Famine)
 * are taken as 1.14d's, as D2R_REWORDED's wording is, so a D2R player's new drops roll as everyone's without
 * extracting again.
 */
export function useItemStats(tables: ItemStatData | null) {
  // Our own uniques' rows beside D2's (ownUniques.ts, HOR-9089).
  data = tables?.uniques && tables.stats ? { ...tables, uniques: { ...tables.uniques, ...OWN_UNIQUES }, stats: wordedAs114(tables.stats), ...rowsAs114(tables) } : null;
}

/** The set items' and runewords' tables with 1.14d's rows where D2R's differ (D2R_ROWS); the same tables otherwise. */
function rowsAs114(tables: ItemStatData): Pick<ItemStatData, 'setItems' | 'runewords'> {
  const as114 = <R extends { props: Prop[] }>(table: 'setItems' | 'runewords', rows: Record<string, R> | undefined) => {
    if (!rows) return rows;
    let out = rows;
    for (const name of Object.keys(D2R_ROWS[table])) {
      const row = Object.hasOwn(rows, name) ? rows[name] : undefined;
      const back = row && as114Row(table, name, row);
      if (back && back !== row) out = { ...out, [name]: back };
    }
    return out;
  };
  return { setItems: as114('setItems', tables.setItems), runewords: as114('runewords', tables.runewords) };
}

/**
 * What `run` gives with a set item's or runeword's row as the other install's tables have it (HOR-4810, D2R_ROWS):
 * D2R's for these tables' 1.14d's, so the legit check can roll a seed again on the row it rolled on (items.ts
 * rollMatches). Undefined for a row the installs don't differ in, or without the tables.
 */
export function withOtherInstallRow<T>(rarity: 'set' | 'runeword', name: string, run: () => T): T | undefined {
  const held = data;
  if (!held) return undefined;
  let swapped: ItemStatData | null = null;
  if (rarity === 'set') {
    const row = held.setItems?.[name];
    const other = row && otherInstallRow('setItems', name, row);
    if (other) swapped = { ...held, setItems: { ...held.setItems, [name]: other } };
  } else {
    const row = held.runewords?.[name];
    const other = row && otherInstallRow('runewords', name, row);
    if (other) swapped = { ...held, runewords: { ...held.runewords, [name]: other } };
  }
  if (!swapped) return undefined;
  data = swapped;
  try {
    return run();
  } finally {
    data = held;
  }
}

/**
 * What `run` gives with a unique of ours under `row`, a row it had before (ownUniques.ts OWN_PAST, HOR-9177), so the legit
 * check rolls an old copy's seed again on the row it was made on (items.ts rollMatches): every property draws once, so a
 * row of another length rolls another defense from the same seed. Undefined without the tables.
 */
export function withUniqueRow<T>(name: string, row: { level: number; props: Prop[] }, run: () => T): T | undefined {
  const held = data;
  if (!held) return undefined;
  data = { ...held, uniques: { ...held.uniques, [name]: row } };
  try {
    return run();
  } finally {
    data = held;
  }
}

/** The stats' descriptions with 1.14's wording where D2R's differs (D2R_REWORDED). */
function wordedAs114(stats: ItemStatData['stats']): ItemStatData['stats'] {
  const out = { ...stats };
  for (const [stat, wording] of Object.entries(D2R_REWORDED)) if (Object.hasOwn(out, stat)) out[stat] = { ...out[stat], ...wording };
  return out;
}

export function hasItemStats() {
  return !!data;
}

/** itemratio.txt's rows: the extraction's, or 1.14's own without them (HOR-973). */
export function itemRatios(): ItemRatio[] {
  return data?.itemRatio?.length ? data.itemRatio : ITEM_RATIOS_114;
}

export function baseInfo(base: string): BaseInfo {
  return data?.bases[base] ?? {};
}

/** One of a class's skills as D2's StaffMods draw them (HOR-5878): its skills.txt Id and the item type it asks (itypea1). */
export interface StaffSkill {
  id: number;
  itype?: string;
}

/** Whether the tables hold D2's StaffMods (HOR-5878): an extraction older than it has none, and no base rolls them then. */
export function hasStaffMods() {
  return !!(data?.staffMods && data.classSkills);
}

/**
 * The skills a base of D2 item type `itype` rolls its StaffMods from (HOR-5878): its itemtypes.txt StaffMods class's,
 * in skills.txt's order. None for a type without them (an Amazon's, a sword) or without the tables.
 */
export function staffSkills(itype: string): readonly StaffSkill[] {
  const cls = data?.staffMods?.[itype];
  // HOR-9473: none of his (a dagger's, his own bases'), with his rolls set aside.
  if (cls === D2_CODES.warlock && warlockPoolsAside()) return [];
  return (cls && data?.classSkills?.[cls]) || [];
}

/** uniqueitems.txt lvl req: the character level a unique asks (HOR-451); 0 without the tables. */
export function uniqueLevelReq(name: string) {
  return data?.uniques[name]?.level ?? 0;
}

/**
 * Whether the tables hold the runewords (HOR-180): an extraction older than it has none, and none drops then. Nor from
 * one whose runewords read no properties of their own (HOR-4922: withProps).
 */
export function hasRunewords() {
  return !!(data?.runewords && data.runes) && Object.values(data.runewords).some(withProps);
}

/**
 * Whether the tables hold runeword `name`'s row with its own properties (HOR-180): one they don't never drops, as it
 * would have no stats, nor one whose row read none (HOR-4922), as it would have its runes' alone.
 */
export function hasRunewordRow(name: string) {
  const row = data?.runewords?.[name];
  return !!row && withProps(row) && !!data!.runes;
}

/** A runeword row with properties of its own, as each of 1.14's has (HOR-4922: an extraction once gave them none). */
const withProps = (row: RunewordRow) => Array.isArray(row.props) && row.props.length > 0;

/**
 * Whether a runeword's rolled `stats` are its `runes`' in `slot` alone (HOR-4922): an extraction gave its row no
 * properties of its own, and it dropped with its runes' lines and nothing else. False without its row's own properties
 * in the tables, when it can't be told or rolled again.
 */
export function runesOnly(name: string, runes: readonly string[], slot: RuneSlot, stats: readonly ItemStat[]): boolean {
  const row = data?.runewords?.[name];
  if (!row || !withProps(row) || !data?.runes) return false;
  // rollProps pushes one stat a property's stat.
  const runeStats = runes.flatMap((rune) => data!.runes![rune]?.[slot] ?? []).reduce((sum, prop) => sum + prop.stats.length, 0);
  return stats.length === runeStats;
}

/**
 * A unique's or set item's own sockets as its row has them (HOR-4663): its item_numsockets property's par, which the
 * seven rows that read min and max 0 put their count in (Hone Sundan's 3, Griswold's Honor's 3), as D2's property
 * function 14 reads it. 0 for a row with none, or a par of 0; null without the tables.
 */
export function socketsPar(rarity: string, name: string): number | null {
  const row = rarity === 'unique' ? data?.uniques[name] : rarity === 'set' ? data?.setItems?.[name] : undefined;
  if (!data) return null;
  const prop = row?.props.find((p) => p.stats.some((s) => s.stat === 'item_numsockets'));
  return prop?.par ?? 0;
}

/**
 * The most sockets base `base` takes at item level `ilvl` (HOR-180), as D2 caps them: itemtypes.txt's MaxSock1 to item
 * level 25, MaxSock25 to 40, MaxSock40 past it. 0 without the tables or for a base with none.
 */
export function socketsAt(base: string, ilvl: number) {
  const sockets = data?.bases[base]?.sockets;
  return sockets ? sockets[ilvl <= 25 ? 0 : ilvl <= 40 ? 1 : 2] : 0;
}

/** setitems.txt lvl req: the character level a set item asks (HOR-174); 0 without the tables. */
export function setItemLevelReq(name: string) {
  return data?.setItems?.[name]?.level ?? 0;
}

/** A set item's tint on the hero, its setitems.txt chrtransform (a colors.txt code), as a unique's gear.json has. */
export function setItemColor(name: string): string | undefined {
  return data?.setItems?.[name]?.color;
}

/**
 * The level an item's +N to a skill asks, as D2's ITEMS_GetRequiredLevel (D2MOO Items.cpp) counts it: the skill's
 * skills.txt reqlevel for a single skill (item_singleskill), and 6 more for another class's (item_nonclassskill) unless
 * `cls` is its class. 0 for a skill the tables don't hold.
 */
export function skillLevelReq(stat: ItemStat, cls?: ClassName) {
  const info = stat.param !== undefined ? data?.skills[String(stat.param)] : undefined;
  if (!info) return 0;
  if (stat.stat === 'item_singleskill') return info.reqlevel;
  if (stat.stat !== 'item_nonclassskill') return 0;
  return info.reqlevel + (cls && info.cls === D2_CODES[cls] ? 0 : 6);
}

/**
 * D2's class order, as charstats.txt lists them and skill tabs and class skills count them: D2R's Warlock eighth (tabs
 * 21-23), in his playtest alone (HOR-4429).
 */
const D2_CLASSES: ClassName[] = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin', ...(warlockInstalled ? (['warlock'] as const) : [])];
/** skills.txt charclass: each class's code. */
const D2_CODES = installedClasses<Record<ClassName, string>>({ warlock: 'war', amazon: 'ama', sorceress: 'sor', necromancer: 'nec', paladin: 'pal', barbarian: 'bar', druid: 'dru', assassin: 'ass' });

/**
 * charstats.txt BlockFactor: what the class adds to a shield's Chance to Block (25 for an Amazon, Assassin or
 * Barbarian, 30 for a Paladin, 20 for the rest); 0 without the tables.
 */
export function blockFactor(cls: ClassName) {
  return data?.classes[D2_CLASSES.indexOf(cls)]?.blockFactor ?? 0;
}

/** D2's rand(min, max), both ends in. */
const roll = (min: number, max: number) => min + Math.floor(simRandom() * (Math.max(min, max) - min + 1));

/**
 * A row's stats where every property is fixed, read with no draw (HOR-9177, items.ts upgradeOwnUnique): what any roll of
 * it makes, so a saved item is told apart from one of another row's without moving the world's generator.
 */
export function fixedRowStats(props: Prop[], ilvl: number): ItemStat[] {
  return rollProps(props, ilvl, (min) => min);
}

/**
 * The unique's D2 stats, each property rolled once between its min and max as D2 does (res-all's one roll goes on all
 * four resistances), at item level `ilvl`. Null without the tables or for a unique they don't hold.
 */
export function rollUniqueStats(name: string, ilvl: number): ItemStat[] | null {
  const def = data?.uniques[name];
  return def ? rollProps(withWarlockTab(name, def.props), ilvl) : null;
}

/**
 * A unique's properties with the Warlock tree D2R gives it (HOR-9495, d2rItems.ts WARLOCK_TAB_PROPS: Wraithstep's
 * skilltab-war) last, in a game with him and his pools in: one rolled before (20261217.2 and earlier) rolls again
 * without it where they're put aside (withoutWarlockPools, items.ts rollMatches), and so does a classic game's.
 */
function withWarlockTab(name: string, props: Prop[]): Prop[] {
  const tab = Object.hasOwn(WARLOCK_TAB_PROPS, name) ? WARLOCK_TAB_PROPS[name] : undefined;
  return tab && warlockInstalled && !warlockPoolsAside() ? [...props, tab] : props;
}

/** What a rune adds by what it's socketed in (gems.txt): body armour takes a helm's, as D2's does. */
export type RuneSlot = keyof RuneRow;

/**
 * A runeword's D2 stats (HOR-180), rolled as a unique's are (rollUniqueStats): its own properties (runes.txt), then
 * each of its `runes`' in a `slot` (gems.txt), as D2 adds them. Null without the tables, for one they don't hold, or
 * for one whose row read no properties of its own (HOR-4922).
 */
export function rollRunewordStats(name: string, runes: readonly string[], slot: RuneSlot, ilvl: number): ItemStat[] | null {
  const def = data?.runewords?.[name];
  if (!def || !withProps(def) || !data?.runes) return null;
  const runeProps = runes.flatMap((rune) => data!.runes![rune]?.[slot] ?? []);
  return rollProps([...def.props, ...runeProps], ilvl);
}

/**
 * Whether a unique, set item or runeword of that name is D2's indestructible (HOR-5632): its row's indestruct property,
 * which sets no stat. False without the tables or with tables older than HOR-5632's.
 */
export function indestructibleRow(rarity: string, name: string): boolean {
  const row = rarity === 'unique' ? data?.uniques[name] : rarity === 'set' ? data?.setItems?.[name] : rarity === 'runeword' ? data?.runewords?.[name] : undefined;
  return !!row?.indestructible;
}

/**
 * A set item's D2 stats (HOR-174), rolled as a unique's are (rollUniqueStats): its own properties, then each place of
 * its green bonuses (`bonus`, setitems.txt's aprop1-5, a place's two properties together). Null without the tables or
 * for a set item they don't hold.
 */
export function rollSetItemStats(name: string, ilvl: number): { stats: ItemStat[]; bonus?: ItemStat[][] } | null {
  const def = data?.setItems?.[name];
  if (!def) return null;
  const stats = [...rollProps(def.props, ilvl), ...alwaysOnStats(name, ilvl)];
  const bonus = def.bonus?.map((place) => rollProps(place, ilvl));
  return { stats, ...(bonus?.length && { bonus }) };
}

/**
 * A set item's always-on bonus stats (HOR-5125, SetItemRow.alwaysOn), after its own: Trang-Oul's Claws' +25% to Poison
 * Skill Damage. Each of 1.14d's is a fixed number, which draws no random number, so a seed rolls its other stats and its
 * defense as it did before them; a range would draw one.
 */
export function alwaysOnStats(name: string, ilvl: number): ItemStat[] {
  const props = data?.setItems?.[name]?.alwaysOn ?? [];
  return props.length ? rollProps(props, ilvl, (min, max) => (min === max ? min : roll(min, max))) : [];
}

/**
 * Which of a set item's green bonus places are on (HOR-174), as D2 turns them on: by count, place k (from 0) once k + 2
 * of its set are worn, it among them; by item (Civerb's Ward alone), place k with the kth other piece of its set worn,
 * in setitems.txt's order. `pieces` is its set's pieces in that order, `worn` the names of those worn.
 */
export function bonusPlacesOn(name: string, pieces: readonly string[], worn: ReadonlySet<string>): number[] {
  const def = data?.setItems?.[name];
  const places = def?.bonus?.length ?? 0;
  if (!def || places === 0 || !worn.has(name)) return [];
  if (def.bonusBy === 'item') {
    const others = pieces.filter((piece) => piece !== name);
    return others.flatMap((piece, k) => (k < places && worn.has(piece) ? [k] : []));
  }
  const count = pieces.filter((piece) => worn.has(piece)).length;
  return Array.from({ length: Math.max(0, Math.min(places, count - 1)) }, (_, k) => k);
}

/** Each set's own bonuses as stats (setBonusStats), worked out once a table: sets.txt's are fixed numbers. */
const SET_BONUS_STATS = new WeakMap<ItemStatData, Map<string, { partial: ItemStat[][]; full: ItemStat[] }>>();

/**
 * A set's own bonuses as D2 stats (HOR-174): sets.txt's with 2, 3, 4 and 5 of it worn (`partial`), and the whole set's
 * (`full`). Their numbers are fixed (Cathan's Fire Damage's min and max are a damage range's, both kept), so they're
 * worked out once and draw no random number. A proc of level 0 would take item level 99's; none has one.
 */
export function setBonusStats(set: string): { partial: ItemStat[][]; full: ItemStat[] } | null {
  const row = data?.sets?.[set];
  if (!data || !row) return null;
  let cache = SET_BONUS_STATS.get(data);
  if (!cache) SET_BONUS_STATS.set(data, (cache = new Map()));
  let stats = cache.get(set);
  if (!stats) {
    const fixed = (props: Prop[]) => rollProps(props, 99, (min) => min);
    stats = { partial: row.partial.map(fixed), full: fixed(row.full) };
    cache.set(set, stats);
  }
  return stats;
}

/**
 * A property's max, but a random class's skills (func 36, randclassskill: the Hellfire Torch's) reach the Warlock too
 * in a game with him (HOR-9480, the owner, 16 Dec): charstats.txt's eighth, 7, past the row's 6. D2R's own row stops at
 * the seven; ours gives his heroes their Torch. A Torch rolled before (20261216.3 and earlier) drew among the seven,
 * so its seed rolls the seven again where the pools are put aside (withoutWarlockPools, items.ts rollMatches).
 */
function classSkillMax(prop: Prop): number {
  if (!warlockInstalled || warlockPoolsAside() || prop.max !== 6 || !prop.stats.some((s) => s.func === 36)) return prop.max;
  return D2_CLASSES.length - 1;
}

/** Properties' D2 stats, each rolled once between its min and max (`draw`, D2's rand by default) at item level `ilvl`. */
function rollProps(props: Prop[], ilvl: number, draw: (min: number, max: number) => number = roll): ItemStat[] {
  const stats: ItemStat[] = [];
  for (const prop of props) {
    const value = draw(prop.min, classSkillMax(prop));
    for (const { stat, func, val } of prop.stats) {
      const push = (v: number, param?: number, level?: number) =>
        stats.push({ stat, value: v, ...(param !== undefined && { param }), ...(level !== undefined && { level }) });
      switch (func) {
        // An element's min and max damage, and its cold or poison length, as given.
        case 15:
          push(prop.min);
          break;
        case 16:
          push(prop.max);
          break;
        // par is the value: per-level stats (in eighths), a length in frames. A line with no par rolls between its min
        // and max, as D2 1.14d's does (HOR-4305: Fortitude's life a level, Leaf's defense a level).
        case 17:
          push(prop.par || value);
          break;
        // A skill tab, a single skill or an aura (par), or an element's or class's skills (val). A par to parMax is
        // one of them at random (HOR-9495: D2R's propertygroups.txt, Wraithstep's Warlock tree), rolled after the value.
        case 10:
        case 22:
          push(value, prop.parMax === undefined ? prop.par : draw(prop.par ?? 0, prop.parMax));
          break;
        case 21:
          push(value, val);
          break;
        // A proc: min is its chance, max its level; a charge: min its charges, max its level.
        case 11:
        case 19:
          push(prop.min, prop.par, procLevel(prop.par, prop.max, ilvl));
          break;
        // One of skills min to max, at level par (Ormus' Robes).
        case 12:
          push(prop.par ?? 1, draw(prop.min, prop.max));
          break;
        // A random class's skills (randclassskill, HOR-6135: the Hellfire Torch's): val the levels, the class the roll
        // between min and max (charstats.txt's order, 0-6, to 7 with the Warlock: classSkillMax), as D2's func 36.
        case 36:
          push(val ?? 0, value);
          break;
        default:
          push(value);
      }
    }
  }
  return stats;
}

/**
 * Where a unique's, set item's or runeword's (with its `runes`' in `slot`) own stats hold a func-17 line with no par,
 * by place in its rolled stats: a roll between min and max since HOR-4305, a 0 before it (Fortitude's life a level,
 * Leaf's defense a level, Griswold's Valor's cold absorb, five cold lengths). None without the tables.
 */
export function unparredPlaces(
  rarity: 'unique' | 'set' | 'runeword',
  name: string,
  runes: readonly string[] = [],
  slot: RuneSlot = 'weapon',
): { index: number; stat: string; min: number; max: number }[] {
  const row = rarity === 'set' ? data?.setItems?.[name] : rarity === 'runeword' ? data?.runewords?.[name] : data?.uniques[name];
  if (!row) return [];
  const props = rarity === 'runeword' ? [...row.props, ...runes.flatMap((rune) => data!.runes?.[rune]?.[slot] ?? [])] : row.props;
  const places: { index: number; stat: string; min: number; max: number }[] = [];
  let index = 0;
  // rollProps pushes one stat a property's stat, in this order.
  for (const prop of props) {
    for (const { stat, func } of prop.stats) {
      if (func === 17 && !prop.par) places.push({ index, stat, min: Math.min(prop.min, prop.max), max: Math.max(prop.min, prop.max) });
      index++;
    }
  }
  return places;
}

/**
 * What each of a row's stats can roll, by stat and param (HOR-3192: the item box's "[10-30]" while Alt is held): the
 * stats whose value is the prop's roll from its min to its max, where those differ. Not what's given as it is (an
 * element's min or max damage alone, a length, a per-level stat), a proc's chance or a charge's charges, nor Ormus'
 * skill. A stat two props set (summed in the box, describeStats) has none: no one range is its.
 */
export function propRanges(props: readonly Prop[]): Map<string, [number, number]> {
  const ranges = new Map<string, [number, number]>();
  const twice = new Set<string>();
  for (const prop of props) {
    for (const { stat, func, val } of prop.stats) {
      if (func === 15 || func === 16 || func === 17 || func === 11 || func === 19 || func === 12) continue;
      const param = func === 10 || func === 22 ? prop.par : func === 21 ? val : undefined;
      const key = rangeKey(stat, param);
      if (ranges.has(key)) twice.add(key);
      ranges.set(key, [Math.min(prop.min, prop.max), Math.max(prop.min, prop.max)]);
    }
  }
  for (const key of twice) ranges.delete(key);
  for (const [key, [min, max]] of ranges) if (min === max) ranges.delete(key);
  return ranges;
}

/** One of D2's uniques' lines (HOR-8111, craft.ts): its stat and param, the span its uniques roll over, and their bases. */
export interface UniqueLineSpan {
  stat: string;
  param?: number;
  min: number;
  max: number;
  /** A proc's, a charge's or an aura's level span, where its uniques give one. */
  level?: [number, number];
  /** The uniques that carry it, by name, each with the most it rolls it at. */
  uniques: Map<string, number>;
}

/**
 * Every line of `stats` the uniques carry (HOR-8111, Tools of the Trade's unique lines), by the group `groupOf` puts
 * each unique in (a unique it puts in none is left out): in each group each stat and param once, its span the least to
 * the most the group's uniques roll it at item level 99, with the uniques that carry it and each one's most (the wiki
 * names the ones at the top, HOR-8848). One span across every unique read +5 to All Skills (a staff's) onto a Mage
 * Plate, and 100% Deadly Strike onto boots (HOR-8619): craft.ts groups them by its bases' type. None without the
 * tables. A unique named in `rows` is read at that row, not the tables' (HOR-9141: the crafts' frozen Horns).
 */
export function uniqueLineSpans(
  stats: ReadonlySet<string>,
  groupOf: (name: string) => string | undefined = () => '',
  rows: Readonly<Record<string, { props: Prop[] }>> = {},
): Map<string, Map<string, UniqueLineSpan>> {
  const groups = new Map<string, Map<string, UniqueLineSpan>>();
  if (!data) return groups;
  for (const [name, own] of Object.entries(data.uniques)) {
    const group = groupOf(name);
    if (group === undefined) continue;
    // A unique read at another row than the tables' (`rows`: craft.ts's frozen ones, HOR-9141).
    const row = Object.hasOwn(rows, name) ? rows[name] : own;
    const spans = groups.get(group) ?? new Map<string, UniqueLineSpan>();
    groups.set(group, spans);
    const rolled = [...rollProps(row.props, 99, (min) => min), ...rollProps(row.props, 99, (_, max) => max)];
    for (const s of rolled) {
      if (!stats.has(s.stat) || s.value <= 0) continue;
      const key = rangeKey(s.stat, s.param);
      const had = spans.get(key);
      const span = had ?? { stat: s.stat, ...(s.param !== undefined && { param: s.param }), min: s.value, max: s.value, uniques: new Map<string, number>() };
      span.min = Math.min(span.min, s.value);
      span.max = Math.max(span.max, s.value);
      if (s.level !== undefined) span.level = span.level ? [Math.min(span.level[0], s.level), Math.max(span.level[1], s.level)] : [s.level, s.level];
      span.uniques.set(name, Math.max(span.uniques.get(name) ?? 0, s.value));
      spans.set(key, span);
    }
  }
  return groups;
}

/** A stat's key in propRanges: its name and its param. */
export const rangeKey = (stat: string, param?: number) => `${stat}|${param ?? ''}`;

/**
 * What each of a unique's (or a set item's, `set`, or a runeword's) own properties can roll (propRanges), by its name;
 * none without the tables. A runeword's `runes` in `slot` add theirs: a rune's fixed number on a stat the runeword rolls
 * moves its range, as the box's line sums them (HOR-4341: Famine's 270-320% and Ohm's 50% Enhanced Damage read
 * [320-370]); one a rune rolls too has none, as a stat two properties roll.
 */
export function itemRanges(
  name: string,
  rarity: 'unique' | 'set' | 'runeword' = 'unique',
  runes: readonly string[] = [],
  slot: RuneSlot = 'weapon',
): Map<string, [number, number]> {
  const row = rarity === 'set' ? data?.setItems?.[name] : rarity === 'runeword' ? data?.runewords?.[name] : data?.uniques[name];
  if (!row) return new Map();
  const ranges = propRanges(row.props);
  if (rarity !== 'runeword') return ranges;
  for (const prop of runes.flatMap((rune) => data!.runes?.[rune]?.[slot] ?? [])) {
    for (const { stat, func, val } of prop.stats) {
      const key = rangeKey(stat, func === 10 || func === 22 ? prop.par : func === 21 ? val : undefined);
      const range = ranges.get(key);
      if (!range) continue;
      if (prop.min === prop.max) ranges.set(key, [range[0] + prop.min, range[1] + prop.min]);
      else ranges.delete(key);
    }
  }
  return ranges;
}

/** A range as the item box writes it: "[10-30]". */
export const rangeText = ([min, max]: readonly [number, number]) => `[${min}-${max}]`;

/**
 * A proc's or charge's level; where uniqueitems.txt gives 0 D2 works it out from the item level (its chance-to-cast and
 * charges property functions, HOR-2826): a level for every 4 the item level is past the skill's skills.txt reqlevel,
 * plus one, from 1 to its maxlvl (Stormrider's Charged Bolt is 19 at item level 73, Hellslayer's Fire Ball 16). It
 * scaled reqlevel-99 onto 1-maxlvl before, which the level never falls under: that gave Snowclash's Blizzard and The
 * Rising Sun's Meteor 20 at item level 99, where D2's are 19, and they keep it (the no-nerfs rule in docs/working.md).
 */
export function procLevel(skill: number | undefined, level: number, ilvl: number) {
  if (level > 0) return level;
  const info = skill !== undefined ? data?.skills[skill] : undefined;
  if (!info) return 1;
  const d2 = Math.floor((ilvl - info.reqlevel) / 4) + 1;
  const before = Math.floor(((ilvl - info.reqlevel) * info.maxlvl) / (99 - info.reqlevel));
  return Math.max(1, Math.min(info.maxlvl, Math.max(d2, before)));
}

/**
 * A base's defense for an item that keeps none of its own (a magic or rare armour's): the middle of armor.txt's
 * minac-maxac (HOR-5089). Undefined for a base without defense (weapons, jewellery) or without the tables.
 */
export function baseDefense(base: string): number | undefined {
  const range = data?.bases[base]?.defense;
  return range && Math.floor((range[0] + range[1]) / 2);
}

/**
 * A unique's or runeword's defense as rolled on `from`, on base `to` (HOR-6256, Charsi's Upgrade): as far up `to`'s
 * minac-maxac as it was up `from`'s, by their middles' ratio. As it was without the tables.
 */
export function upgradedDefense(defense: number, from: string, to: string): number {
  const was = data?.bases[from]?.defense;
  const now = data?.bases[to]?.defense;
  if (!was || !now || was[0] + was[1] <= 0) return defense;
  return Math.round((defense * (now[0] + now[1])) / (was[0] + was[1]));
}

/**
 * A base's defense for a unique, as D2 rolls it: anywhere in armor.txt's minac-maxac, or the most plus one with
 * Enhanced Defense. Undefined for a base without defense (weapons, jewellery) or without the tables.
 */
export function rollDefense(base: string, stats: ItemStat[]): number | undefined {
  const range = data?.bases[base]?.defense;
  if (!range) return undefined;
  return stats.some((s) => s.stat === 'item_armor_percent') ? range[1] + 1 : roll(range[0], range[1]);
}

// --- What the stats do here --------------------------------------------------------------------------------------

/**
 * D2's Blessed Aim at level 1 is +75% Attack Rating; here it's this game's crit chance (classes/paladin.ts BLESSED_AIM,
 * 6%), so gear's Attack Rating crits at that rate. A flat point counts as a quarter of a percent, about what it adds to
 * a level-20 hero's own Attack Rating of some 400.
 */
export const AR_PER_POINT = 0.25;

const m = (stat: StatId, value: number): Mod => ({ stat, value });

/** Whether a game skill takes item levels as an active one of a class's kit (passives: gamePassive). */
function gameSkill(info: SkillInfo | undefined): string | null {
  if (!info) return null;
  const camel = camelCase(info.skill);
  return camel in SKILLS ? camel : null;
}

/** skills.txt's name as this game's ids go: "Fist of the Heavens" → fistOfTheHeavens. */
function camelCase(skill: string) {
  const id = skill.replace(/[^A-Za-z ]/g, '').replace(/ (\w)/g, (_, c: string) => c.toUpperCase());
  return id.charAt(0).toLowerCase() + id.slice(1);
}

/**
 * Added damage, min and max, as the stats a magic affix rolls them in (HOR-227): their average adds to the hero's weapon
 * damage (items.ts gearTotals). Magic damage, which no affix rolls, a unique's (Lightsabre's), is kept apart too since
 * HOR-693, where it went straight to flat damage: a weapon blow deals each element's share as that element.
 */
const ADDED_DAMAGE: Record<string, StatId> = {
  mindamage: 'minDamage',
  maxdamage: 'maxDamage',
  firemindam: 'fireMinDamage',
  firemaxdam: 'fireMaxDamage',
  lightmindam: 'lightningMinDamage',
  lightmaxdam: 'lightningMaxDamage',
  coldmindam: 'coldMinDamage',
  coldmaxdam: 'coldMaxDamage',
  magicmindam: 'magicMinDamage',
  magicmaxdam: 'magicMaxDamage',
};

/**
 * Each D2 stat's effect as this game's stats, where it has one (see the list in items.ts). A stat missing here, or
 * returning nothing, means nothing in this game and reads greyed.
 */
/** Every D2 stat with an effect here (`EFFECTS`'s keys), for the website's word table. */
export function effectStats(): string[] {
  return Object.keys(EFFECTS);
}

const EFFECTS: Record<string, (s: ItemStat, all: ItemStat[]) => Mod[]> = {
  item_allskills: (s) => [m('allSkills', s.value)],
  // D2's elements: 1 fire, 2 lightning, 4 cold.
  item_elemskill: (s) => {
    const stat = ({ 1: 'fireSkills', 2: 'lightningSkills', 4: 'coldSkills' } as Record<number, StatId>)[s.param ?? 0];
    return stat ? [m(stat, s.value)] : [];
  },
  item_addclassskills: (s) => (D2_CLASSES[s.param ?? -1] ? [m(classSkillStat(D2_CLASSES[s.param!]), s.value)] : []),
  item_addskill_tab: (s) => {
    const tab = skillTab(s);
    const cls = D2_CLASSES[Math.floor(tab / 3)];
    return cls ? [m(treeStat(cls, ((tab % 3) + 1) as SkillPage), s.value)] : [];
  },
  // A passive of the class's takes it too, the Paladin's auras among them (upgrades.ts passiveBonus, HOR-386).
  item_singleskill: (s) => oneSkill(s),
  // Another class's skill on any gear (D2's oskill, descfunc 28: Dragonscale's +10 Hydra, Wolfhowl's Werewolf,
  // Lycanthropy and Feral Rage), which D2 gives whoever wears it: its own stat. For its own class it's levels on the
  // skill, whole (items.ts applyGear, HOR-4792; D2 holds it to +3 there). Any other class casts the skill from the gear
  // at that level, or has the passive (gearSkills.ts, HOR-180).
  item_nonclassskill: (s) => oneSkill(s, 'oskill'),
  strength: (s) => [m('strength', s.value)],
  dexterity: (s) => [m('dexterity', s.value)],
  energy: (s) => [m('energy', s.value)],
  vitality: (s) => [m('vitality', s.value)],
  maxhp: (s) => [m('life', s.value)],
  item_hp_perlevel: (s) => [m('lifePerLevel', s.value)],
  // Replenish Life in D2's points, which items.ts gearTotals makes a third of it in life a second, as a magic affix's
  // (HOR-313).
  hpregen: (s) => [m('replenishLife', s.value)],
  // D2's stamina stats as life regeneration (HOR-5223, items.ts STAMINA_REGEN): the hero has no stamina here.
  maxstamina: (s) => [m('stamina', s.value)],
  item_stamina_perlevel: (s) => [m('staminaPerLevel', s.value)],
  staminarecoverybonus: (s) => [m('healStamina', s.value)],
  item_regenstamina_perlevel: (s) => [m('healStaminaPerLevel', s.value)],
  item_fastercastrate: (s) => [m('fcr', s.value)],
  // Faster Cast Rate at half (items.ts gearTotals): attacks are skills on the same cooldowns as spells here.
  item_fasterattackrate: (s) => [m('attackSpeed', s.value)],
  item_fastermovevelocity: (s) => [m('frw', s.value)],
  item_magicbonus: (s) => [m('magicFind', s.value)],
  item_goldbonus: (s) => [m('goldFind', s.value)],
  // Enhanced Defense as a magic armour's (HOR-312): items.ts gearTotals makes each item's its own Damage Reduction,
  // 15 × ln(1 + ED / 100) (enhancedDefenseReduction).
  item_armor_percent: (s) => [m('enhancedDefense', s.value)],
  // Defense as Damage Reduction, as the bases' own (+60 Defense is 1%), and Damage Reduced: by N% as it is, by N in
  // D2's points as a magic affix's (HOR-313), a third of a percent a point (items.ts gearTotals).
  armorclass: (s) => [m('damageReduction', s.value / 60)],
  damageresist: (s) => [m('damageReduction', s.value)],
  normal_damage_reduction: (s) => [m('damageReduced', s.value)],
  fireresist: (s) => [m('fireResist', s.value)],
  coldresist: (s) => [m('coldResist', s.value)],
  lightresist: (s) => [m('lightningResist', s.value)],
  poisonresist: (s) => [m('poisonResist', s.value)],
  maxfireresist: (s) => [m('maxFireResist', s.value)],
  maxcoldresist: (s) => [m('maxColdResist', s.value)],
  maxlightresist: (s) => [m('maxLightningResist', s.value)],
  maxpoisonresist: (s) => [m('maxPoisonResist', s.value)],
  item_attackertakesdamage: (s) => [m('thorns', s.value)],
  item_attackertakeslightdamage: (s) => [m('lightningThorns', s.value)],
  lifedrainmindam: (s) => [m('lifeLeech', s.value)],
  item_crushingblow: (s) => [m('crushingBlow', s.value)],
  item_deadlystrike: (s) => [m('deadlyStrike', s.value)],
  item_deadlystrike_perlevel: (s) => [m('deadlyPerLevel', s.value)],
  item_openwounds: (s) => [m('openWounds', s.value)],
  item_pierce: (s) => [m('pierce', s.value)],
  item_healafterkill: (s) => [m('lifeAfterKill', s.value)],
  // ISC itemevent1 kill, itemeventfunc 18: life on killing a demon (HOR-754).
  item_healafterdemonkill: (s) => [m('lifeAfterDemonKill', s.value)],
  item_cannotbefrozen: () => [m('cannotBeFrozen', 1)],
  item_halffreezeduration: () => [m('halfFreeze', 1)],
  item_poisonlengthresist: (s) => [m('poisonLength', s.value)],
  item_undeaddamage_percent: (s) => [m('undeadDamage', s.value)],
  item_demondamage_percent: (s) => [m('demonDamage', s.value)],
  // "+N to Attack Rating" as D2 words it, a quarter of a percent a point (items.ts gearTotals, HOR-230).
  tohit: (s) => [m('attackRatingPoints', s.value)],
  item_tohit_percent: (s) => [m('attackRating', s.value)],
  // +% to an element's skill damage; -% to enemy resistance off the monster's resistance, short of an immunity, as
  // D2's (combat.ts resistance, HOR-732).
  passive_fire_mastery: (s) => [m('fireMastery', s.value)],
  passive_cold_mastery: (s) => [m('coldMastery', s.value)],
  passive_ltng_mastery: (s) => [m('lightningMastery', s.value)],
  passive_pois_mastery: (s) => [m('poisonMastery', s.value)],
  passive_fire_pierce: (s) => [m('firePierce', s.value)],
  passive_cold_pierce: (s) => [m('coldPierce', s.value)],
  passive_ltng_pierce: (s) => [m('lightningPierce', s.value)],
  passive_pois_pierce: (s) => [m('poisonPierce', s.value)],
  // D2R's (HOR-9458): the Warlock's grimoires' and Reign of the Warlock's uniques' magic, and the Sunder Charms'.
  passive_mag_mastery: (s) => [m('magicMastery', s.value)],
  passive_mag_pierce: (s) => [m('magicPierce', s.value)],
  magicresist: (s) => [m('magicResist', s.value)],
  item_pierce_fire_immunity: () => [m('fireSunder', 1)],
  item_pierce_cold_immunity: () => [m('coldSunder', 1)],
  item_pierce_light_immunity: () => [m('lightningSunder', 1)],
  item_pierce_poison_immunity: () => [m('poisonSunder', 1)],
  item_pierce_damage_immunity: () => [m('physicalSunder', 1)],
  item_pierce_magic_immunity: () => [m('magicSunder', 1)],
  // Enhanced Damage, as Attack Damage (items.ts gearTotals): a staff's, a wand's and an orb's too, which raises their
  // attacks and never their spells, as D2's does (HOR-3074; spells don't read Attack Damage, combat.ts attackPower).
  item_maxdamage_percent: (s) => [m('enhancedDamage', s.value)],
  // Added damage: half of each of min and max is the average it adds to a blow (items.ts gearTotals).
  ...Object.fromEntries(Object.entries(ADDED_DAMAGE).map(([stat, id]) => [stat, (s: ItemStat) => [m(id, s.value)]])),
  // D2's "Damage +N" (The Redeemer, Astreon's Iron Ward): N on both the minimum and the maximum (HOR-732).
  item_normaldamage: (s) => [m('minDamage', s.value), m('maxDamage', s.value)],
  // Poison a frame (256ths of a point) as D2's own min and max, the min's mod carrying poisonlength's frames: as a
  // magic affix's and a voodoo head's, so they add up together the D2 way and do the same, the dose on average as flat
  // damage (items.ts poisonOf, gearTotals; HOR-235).
  poisonmindam: (s, all) => {
    const length = all.find((o) => o.stat === 'poisonlength')?.value;
    return [{ ...m('poisonMinDamage', s.value), ...(length && length > 0 && { length }) }];
  },
  poisonmaxdam: (s) => [m('poisonMaxDamage', s.value)],

  // HOR-171: the rest of D2's properties that have a place in a run.
  item_lightradius: (s) => [m('lightRadius', s.value)],
  // Blocking needs a shield, as in D2 (items.ts applyGear); Increased Chance of Blocking adds to the shield's own.
  toblock: (s) => [m('block', s.value)],
  item_fasterblockrate: (s) => [m('fasterBlock', s.value)],
  // HOR-1367: Faster Hit Recovery, on the hero's get-hit (combat.ts hitRecovery), a charm's of Balance's stat too.
  item_fastergethitrate: (s) => [m('fhr', s.value)],
  // Gheed's Fortune's, Edge's: off Charsi's and Gheed's prices for the hero who wears or holds it (meta.ts vendorDiscount).
  item_reducedprices: (s) => [m('reducedPrices', s.value)],
  // Absorb: % of an element's hit (after resistance) and flat points of it turned into life; per level in eighths.
  item_absorbfire_percent: (s) => [m('absorbFirePercent', s.value)],
  item_absorbcold_percent: (s) => [m('absorbColdPercent', s.value)],
  item_absorblight_percent: (s) => [m('absorbLightningPercent', s.value)],
  item_absorbfire: (s) => [m('absorbFire', s.value)],
  item_absorbcold: (s) => [m('absorbCold', s.value)],
  // Spirit's, Crescent Moon's and Oath's (HOR-180): on a magic hit, as the others on theirs (combat.ts absorb).
  item_absorbmagic: (s) => [m('absorbMagic', s.value)],
  item_absorblight: (s) => [m('absorbLightning', s.value)],
  item_absorb_fire_perlevel: (s) => [m('absorbFirePerLevel', s.value)],
  item_absorb_cold_perlevel: (s) => [m('absorbColdPerLevel', s.value)],
  item_absorb_ltng_perlevel: (s) => [m('absorbLightningPerLevel', s.value)],
  // HOR-365: the rest of D2's per-level properties, each on the stat its flat one takes, at the hero's level
  // (items.ts levelledTotals), in eighths as D2's /8 rows (descshift 3).
  item_vitality_perlevel: (s) => [m('vitalityPerLevel', s.value)],
  item_maxdamage_perlevel: (s) => [m('maxDamagePerLevel', s.value)],
  // HOR-174: an element's maximum a level, which only sets carry, on that element's maximum (items.ts levelledTotals).
  item_fire_damagemax_perlevel: (s) => [m('fireMaxDamagePerLevel', s.value)],
  item_cold_damagemax_perlevel: (s) => [m('coldMaxDamagePerLevel', s.value)],
  item_ltng_damagemax_perlevel: (s) => [m('lightningMaxDamagePerLevel', s.value)],
  item_armor_perlevel: (s) => [m('defensePerLevel', s.value)],
  item_find_magic_perlevel: (s) => [m('magicFindPerLevel', s.value)],
  item_damage_demon_perlevel: (s) => [m('demonDamagePerLevel', s.value)],
  item_resist_ltng_perlevel: (s) => [m('lightningResistPerLevel', s.value)],
  item_thorns_perlevel: (s) => [m('thornsPerLevel', s.value)],
  // HOR-1023: Attack Rating and Bonus to Attack Rating a level, in halves as D2's (op param 1, descshift 1), on tohit
  // and item_tohit_percent's stats (Trump, Hawkeye, Visionary; Schaefer's Hammer, Eaglehorn, Pus Spitter).
  item_tohit_perlevel: (s) => [m('attackRatingPerLevel', s.value)],
  item_tohitpercent_perlevel: (s) => [m('attackRatingPercentPerLevel', s.value)],
  // HOR-1019: the per-level rows HOR-866's uniques brought, each on its op stat1 (itemstatcost.txt) as its flat one
  // takes it, at the hero's level: Hellslayer's Strength and Blackoak Shield's Dexterity, the undead slayers' Damage to
  // Undead, Ali Baba's gold, in eighths; Attack Rating against Undead and Demons in halves (op param 1). Enhanced
  // Maximum Damage (op 5: a percent of the weapon's own maximum) as the share of Enhanced Damage it makes of a blow
  // (items.ts levelledTotals), a caster's weapon's too, as its Enhanced Damage (HOR-3074).
  item_strength_perlevel: (s) => [m('strengthPerLevel', s.value)],
  item_dexterity_perlevel: (s) => [m('dexterityPerLevel', s.value)],
  item_maxdamage_percent_perlevel: (s) => [m('maxDamagePercentPerLevel', s.value)],
  item_damage_undead_perlevel: (s) => [m('undeadDamagePerLevel', s.value)],
  item_find_gold_perlevel: (s) => [m('goldFindPerLevel', s.value)],
  item_tohit_undead_perlevel: (s) => [m('undeadAttackRatingPerLevel', s.value)],
  item_tohit_demon_perlevel: (s) => [m('demonAttackRatingPerLevel', s.value)],
  // Increase Maximum Life: op 11, a share of her own life lent as Battle Orders' is (items.ts applyGear, life.ts).
  item_maxhp_percent: (s) => [m('lifePercent', s.value)],
  // +% to Experience Gained, beside the Experience Shrine's, which is the same stat (experience.ts experienceGained).
  item_addexperience: (s) => [m('addExperience', s.value)],
  magic_damage_reduction: (s) => [m('magicReduced', s.value)],
  // Defense vs. Missile as Defense is (÷60), on missiles only; Defense vs. Melee (HOR-1019) on melee blows only.
  armorclass_vs_missile: (s) => [m('missileReduction', s.value / 60)],
  armorclass_vs_hth: (s) => [m('meleeReduction', s.value / 60)],
  // On a monster the hero's attack hits (strikes.ts).
  item_stupidity: (s) => [m('blindTarget', s.value)],
  item_freeze: (s) => [m('freezeTarget', s.value)],
  item_slow: (s) => [m('slowTarget', s.value)],
  // Out of 128, as D2 rolls it: 64 is "Hit Causes Monster to Flee 50%".
  item_howl: (s) => [m('fleeTarget', (s.value * 100) / 128)],
  item_knockback: () => [m('knockback', 1)],
  item_ignoretargetac: () => [m('ignoreDefense', 1)],
  item_fractionaltargetac: (s) => [m('targetDefense', s.value)],
  // Woestave's -50: D2 rolls it negative, the Defense each blow takes off (HOR-754, strikes.ts defenseBonus).
  item_damagetargetac: (s) => (s.value < 0 ? [m('defensePerHit', -s.value)] : []),
  item_preventheal: () => [m('preventHeal', 1)],
  item_restinpeace: () => [m('restInPeace', 1)],
  // D2R's (HOR-7670, Mosaic): the Assassin's releases keep their charges at that chance (classes/assassin.ts).
  item_charge_noconsume: (s) => [m('chargeKeep', s.value)],
  // Attack Rating against Undead and Demons crits against them, as gear's Attack Rating does against anything.
  item_undead_tohit: (s) => [m('undeadAttackRating', s.value * AR_PER_POINT)],
  item_demon_tohit: (s) => [m('demonAttackRating', s.value * AR_PER_POINT)],
  // The Amazon's bow shots (classes/amazon.ts), at the item's level of D2's Magic or Exploding Arrow.
  item_magicarrow: (s) => [m('magicArrows', s.value)],
  item_explosivearrow: (s) => [m('explosiveArrows', s.value)],
  // Mana. Skills here fire on their cooldowns with no mana pool to draw on (the blue globe stays full), so what
  // D2's mana lets a hero do, cast more often, comes as shorter cooldowns (Faster Cast Rate): a quarter of a percent a
  // point of a bigger or faster-filling pool, a whole one a point of what fighting pours in (leech, kills), as a hero
  // here lands blows and kills many times as often as D2's.
  // "+N to Mana" as a magic affix's (HOR-258), which items.ts gearTotals makes the same Faster Cast Rate.
  maxmana: (s) => [m('mana', s.value)],
  // The rest at their MANA_CAST_RATE.
  item_maxmana_percent: (s) => [m('fcr', s.value * MANA_CAST_RATE.item_maxmana_percent)],
  item_mana_perlevel: (s) => [m('manaPerLevel', s.value)],
  manarecoverybonus: (s) => [m('fcr', s.value * MANA_CAST_RATE.manarecoverybonus)],
  item_damagetomana: (s) => [m('fcr', s.value * MANA_CAST_RATE.item_damagetomana)],
  // Mana Stolen as what fighting pours in (items.ts gearTotals).
  manadrainmindam: (s) => [m('manaLeech', s.value)],
  item_manaafterkill: (s) => [m('fcr', s.value * MANA_CAST_RATE.item_manaafterkill)],
  // Procs, charges and auras, on whichever class's kit has the skill (gearSkills.ts). A proc on a kill (itemevent1
  // kill, itemeventfunc 20, as on striking's) since HOR-1019: Executioner's Justice's Decrepify.
  item_skillonhit: (s) => procMods(PROC_STATS.item_skillonhit, s),
  item_skillonattack: (s) => procMods(PROC_STATS.item_skillonattack, s),
  item_skillongethit: (s) => procMods(PROC_STATS.item_skillongethit, s),
  item_skillonkill: (s) => procMods(PROC_STATS.item_skillonkill, s),
  // On death and on level-up (HOR-180: Death's Chain Lightning, Phoenix's Blaze): itemevent1 killed and levelup.
  item_skillondeath: (s) => procMods(PROC_STATS.item_skillondeath, s),
  item_skillonlevelup: (s) => procMods(PROC_STATS.item_skillonlevelup, s),
  item_charged_skill: (s) => {
    const id = castable(s.param !== undefined ? data?.skills[s.param] : undefined);
    return id && s.value > 0 ? [m(`charge:${id}:${s.level ?? 1}`, s.value)] : [];
  },
  item_aura: (s) => {
    const id = gameAura(s.param !== undefined ? data?.skills[s.param] : undefined);
    return id && s.value > 0 ? [m(`aura:${id}`, s.value)] : [];
  },
};

/** Mana as Faster Cast Rate, per point (see EFFECTS): of the pool and its refill, and of what fighting pours in. */
export const MANA_POOL = 0.25;
export const MANA_INCOME = 1;

/**
 * The D2 mana stats that go straight to Faster Cast Rate (EFFECTS), at their rate a point: +% Maximum Mana, Regenerate
 * Mana and Damage Taken Goes to Mana as the pool and its refill, Mana After Each Kill as what fighting pours in. The
 * mana globe's hover counts them from an item's stats (items.ts gearMana, HOR-540), as the totals have them in fcr.
 */
export const MANA_CAST_RATE = {
  item_maxmana_percent: MANA_POOL,
  manarecoverybonus: MANA_POOL,
  item_damagetomana: MANA_POOL,
  item_manaafterkill: MANA_INCOME,
} as const;

/** The stats whose procs cast here (gearSkills.ts), by what rolls them. */
const PROC_STATS = {
  item_skillonhit: 'hit',
  item_skillonattack: 'attack',
  item_skillongethit: 'struck',
  item_skillonkill: 'kill',
  item_skillondeath: 'death',
  item_skillonlevelup: 'levelup',
} as const;

/** A proc's mod: "10% Chance to cast level 16 Lightning on striking" as proc:hit:lightning:16, its chance its value. */
function procMods(trigger: (typeof PROC_STATS)[keyof typeof PROC_STATS], s: ItemStat): Mod[] {
  const id = castable(s.param !== undefined ? data?.skills[s.param] : undefined);
  return id && s.value > 0 ? [m(`proc:${trigger}:${id}:${s.level ?? 1}`, s.value)] : [];
}

/** "+N to <skill>" on the kit's skill or passive of that name: a single skill's (skill:), or an oskill's (oskill:). */
function oneSkill(s: ItemStat, kind: 'skill' | 'oskill' = 'skill'): Mod[] {
  const info = s.param !== undefined ? data?.skills[s.param] : undefined;
  const id = gameSkill(info) ?? gamePassive(info);
  return id ? [m(`${kind}:${id}`, s.value)] : [];
}

/**
 * Whether `stat` is a single skill's (oneSkill's "skill:battleOrders"): a kit's skill or a class's passive here, or the
 * Sorceress's Telekinesis (gamePassive).
 */
export function isSingleSkillStat(stat: string) {
  const id = stat.startsWith('skill:') ? stat.slice('skill:'.length) : '';
  return !!id && (Object.hasOwn(SKILLS, id) || Object.hasOwn(CLASS_PASSIVES, id) || id === 'telekinesis');
}

/** Whether a D2 skill is one of a class's passives here ("+3 to Iron Skin"): a class's own, or the Sorceress's Telekinesis. */
function gamePassive(info: SkillInfo | undefined): string | null {
  if (!info) return null;
  const id = camelCase(info.skill);
  return Object.hasOwn(CLASS_PASSIVES, id) || (id === 'telekinesis' && info.cls === 'sor') ? id : null;
}

/**
 * What a proc or a charge casts: a kit's skill, or a passive here that's a timed spell in D2 (gearHooks.ts
 * GEAR_PASSIVES, HOR-1028: Enchant, Venom, Fade, Lower Resist), which it gives the hero for D2's length, or a skill no
 * kit has that the gear casts itself (gearHooks.ts GEAR_ONLY_SKILLS, HOR-6135: the Hellfire Torch's Firestorm).
 */
function castable(info: SkillInfo | undefined): string | null {
  const passive = gamePassive(info);
  const own = info && camelCase(info.skill);
  return gameSkill(info) ?? (passive && Object.hasOwn(GEAR_PASSIVES, passive) ? passive : own && GEAR_ONLY_SKILLS.has(own) ? own : null);
}

/** An aura an item can carry for any class: one of the Paladin's (gearHooks.ts GEAR_AURAS). */
function gameAura(info: SkillInfo | undefined): string | null {
  const id = info && camelCase(info.skill);
  return id && GEAR_AURAS.has(id) ? id : null;
}

/**
 * A skill tab stat's tab (class × 3 + its tree). An empty par in D2 1.14d's tables is 0, the Amazon's Bow and Crossbow
 * tab, as D2 reads an empty column: M'avina's Caster's set bonus, Kuko Shakaku, Lycander's Aim, Blood Raven's Charge
 * and the runeword Melody (HOR-7217). The extraction leaves an empty par out, so their stat comes with no param.
 */
function skillTab(s: ItemStat): number {
  return s.param ?? 0;
}

/** What the item's D2 stats do in this game, as its mods. */
export function statMods(stats: ItemStat[]): Mod[] {
  return stats.flatMap((s) => effectOf(s, stats));
}

/** The classes the stats are for: skill tabs', class skills' and single skills' (Bane Ash's Warmth is the Sorceress's). */
export function statClasses(stats: ItemStat[]): ClassName[] {
  return stats.flatMap((s) => {
    const param = s.param ?? -1;
    if (s.stat === 'item_addskill_tab') return D2_CLASSES[Math.floor(skillTab(s) / 3)] ?? [];
    if (s.stat === 'item_addclassskills') return D2_CLASSES[param] ?? [];
    const code = s.stat === 'item_singleskill' ? data?.skills[param]?.cls : undefined;
    const index = code ? (data?.classes.findIndex((c) => c.code === code) ?? -1) : -1;
    return D2_CLASSES[index] ?? [];
  });
}

/**
 * The D2 stats that work without a mod of this game's, elsewhere than the hero's stats, so their lines don't read grey:
 * Requirements -N% scales the Strength and Dexterity a mercenary must have to wear the item (items.ts itemNeeds,
 * HOR-3177). The hero is asked neither (HOR-260).
 */
const WORK_ELSEWHERE = new Set(['item_req_percent']);

/** Whether a D2 stat does anything in this game. */
function hasEffect(s: ItemStat, all: ItemStat[]) {
  return WORK_ELSEWHERE.has(s.stat) || effectOf(s, all).length > 0;
}

/** The item's Requirements +N% or -N% (D2's item_req_percent), all its stats' added up: 0 without one. */
export function requirementPercent(stats: readonly ItemStat[]): number {
  return stats.reduce((sum, s) => (s.stat === 'item_req_percent' ? sum + s.value : sum), 0);
}

/** A stat's mods, by its own name only (a saved "__proto__" is no stat). */
function effectOf(s: ItemStat, all: ItemStat[]): Mod[] {
  return Object.hasOwn(EFFECTS, s.stat) ? EFFECTS[s.stat](s, all) : [];
}

// --- How D2 words them ---------------------------------------------------------------------------------------------

export interface StatLine {
  text: string;
  /** What it can roll, "[10-30]" (HOR-3192), where its stat's prop ranges: an element's damage "[1-3]-[8-12]". */
  range?: string;
  /** itemstatcost.txt descpriority: D2 lists the highest first. */
  priority: number;
  /** It does nothing in this game: greyed. */
  inert: boolean;
  /** The class it's for (a skill tab, a class's skills, one skill), for D2's red when another class holds it. */
  cls?: ClassName;
}

/** D2's sprintf, for the string tables' %d, %+d, %s and %%. */
function format(template: string, ...args: (number | string)[]) {
  let i = 0;
  return template.replace(/%(\+?)([ds%])/g, (_, plus: string, kind: string) => {
    if (kind === '%') return '%';
    const arg = args[i++];
    return plus && typeof arg === 'number' && arg >= 0 ? `+${arg}` : String(arg);
  });
}

const signed = (v: number) => (v >= 0 ? `+${v}` : `${v}`);

/** The line for one stat by its descfunc, or null where D2 shows none (lengths, durability). */
/**
 * The monster descfunc 23 ("Reanimate as:") names, by its param, monstats.txt's row: 1 is skeleton2, the Returned,
 * Tomb Reaver's (the one unique of D2 1.14 with item_reanimate).
 */
const REANIMATE_AS: Record<number, string> = { 1: 'Returned' };

/**
 * How many of a charge stat's `charges` (gearSkills.ts's `charge:` stat) an item's box says are left this run
 * (gearSkills.ts chargesLeft, HOR-3570). Unset, all of them.
 */
export type ChargesLeft = (stat: string, charges: number) => number;

function describeStat(s: ItemStat, desc: StatDesc, clvl: number, left?: ChargesLeft): { text: string; cls?: ClassName } | null {
  const d = data!;
  const v = s.value;
  const str = (v < 0 && desc.neg) || desc.pos;
  // descval: 0 the string alone, 1 the value before it, 2 after.
  const place = (value: string) => (desc.val === 0 ? str : desc.val === 1 ? `${value} ${str}` : `${str} ${value}`);
  const perLevel = Math.floor((v * clvl) / 2 ** (desc.shift ?? 3));
  const skill = s.param !== undefined ? d.skills[s.param] : undefined;
  const skillCls = skill?.cls ? D2_CLASSES[d.classes.findIndex((c) => c.code === skill.cls)] : undefined;
  const only = (cls: ClassName | undefined) => (cls ? d.classes[D2_CLASSES.indexOf(cls)]?.only : '') ?? '';
  switch (desc.func) {
    case 1:
      return { text: place(signed(v)) };
    case 2:
      return { text: place(`${v}%`) };
    case 3:
      return { text: place(`${v}`) };
    case 4:
      return { text: place(`${signed(v)}%`) };
    // Out of 128: Howl's "Hit Causes Monster to Flee 50%".
    case 5:
      return { text: place(`${Math.floor((v * 100) / 128)}%`) };
    // Per character level, at the hero's.
    case 6:
      return { text: `${place(signed(perLevel))} ${desc.str2}` };
    case 7:
      return { text: `${place(`${perLevel}%`)} ${desc.str2}` };
    case 8:
      return { text: `${place(`${signed(perLevel)}%`)} ${desc.str2}` };
    case 9:
      return { text: `${place(`${perLevel}`)} ${desc.str2}` };
    case 11:
      return v > 0 ? { text: format(str, 1, Math.floor(100 / v)) } : null;
    // "Hit Blinds Target", or "Freezes Target +3" past one.
    case 12:
      return { text: v > 1 ? place(signed(v)) : str };
    case 13: {
      // A class with no row in the tables (the Warlock's on 1.14's, HOR-4429) has no line, as a skill tab's.
      const cls = D2_CLASSES[s.param ?? -1];
      const info = d.classes[s.param ?? -1];
      return cls && info ? { text: `${signed(v)} ${info.allSkills}`, cls } : null;
    }
    case 14: {
      const tab = skillTab(s);
      const cls = D2_CLASSES[Math.floor(tab / 3)];
      const info = d.classes[Math.floor(tab / 3)];
      return cls && info ? { text: `${format(info.tabs[tab % 3], v)} ${info.only}`, cls } : null;
    }
    // A proc: "10% Chance to cast level 16 Lightning on striking", with its rest where it casts here and is a long one
    // (HOR-3552, HOR-3711).
    case 15: {
      if (!skill) return null;
      const text = format(str, v, s.level ?? 1, skill.name);
      const id = Object.hasOwn(PROC_STATS, s.stat) ? castable(skill) : null;
      return { text: id ? procLine(text, id) : text };
    }
    case 16:
      return skill ? { text: format(str, v, skill.name) } : null;
    case 19:
      return { text: format(str, v) };
    case 20:
      return { text: place(`${-v}%`) };
    case 21:
      return { text: place(`${-v}`) };
    // "10% Reanimate as: Returned" (HOR-1064): the chance, the string, the monster its param names.
    case 23: {
      const monster = REANIMATE_AS[s.param ?? -1];
      return { text: monster ? `${v}% ${str} ${monster}` : `${v}% ${str}` };
    }
    // A charge: "Level 3 Venom (11/11 Charges)", what's left this run first (HOR-3570), of a RESTED skill's at most
    // what a run spends (gearHooks.ts runCharges, HOR-180): Eternity's "Level 8 Revive (40/88 Charges)".
    case 24: {
      if (!skill) return null;
      const id = castable(skill);
      const now = !id ? v : left ? left(`charge:${id}:${s.level ?? 1}`, v) : runCharges(id, v);
      return { text: `${d.strings.strchrlvl} ${s.level ?? 1} ${skill.name} ${format(str, now, v)}` };
    }
    case 27:
      return skill ? { text: `${signed(v)} ${d.strings.ItemStast1k} ${skill.name} ${only(skillCls)}`.trim(), cls: skillCls } : null;
    case 28:
      return skill ? { text: `${signed(v)} ${d.strings.ItemStast1k} ${skill.name}` } : null;
    default:
      return null;
  }
}

/**
 * The stats with each one set twice summed into one, as D2 adds a stat a unique gives in two properties (Swordback
 * Hold's Attacker Takes Damage of 5 twice reads "of 10", HOR-2216). Alike is the same stat with the same param; a proc
 * or charge (one with a level) stays its own. Summed here, at the box, so items already rolled and saved read right.
 */
function sumAlike(stats: ItemStat[]): ItemStat[] {
  const out: ItemStat[] = [];
  const seen = new Map<string, number>();
  for (const s of stats) {
    const key = s.level === undefined ? `${s.stat}|${s.param ?? ''}` : null;
    const at = key !== null ? seen.get(key) : undefined;
    if (at !== undefined) out[at] = { ...out[at], value: out[at].value + s.value };
    else {
      if (key !== null) seen.set(key, out.length);
      out.push(s);
    }
  }
  return out;
}

/**
 * A line's range from the stats it covers (HOR-3192): an element's min and max damage each theirs, joined ("[1-3]-10"),
 * where either rolls; else the first that rolls (Enhanced Damage's two percents are one roll). None for a line no prop
 * rolls, or one shown as a per-level stat or a length.
 */
function lineRange(covers: ItemStat[], ranges: ReadonlyMap<string, [number, number]>): string | undefined {
  const of = (s: ItemStat) => ranges.get(rangeKey(s.stat, s.param));
  const pair = DAMAGE_PAIRS.find(([min, max]) => covers[0]?.stat === min && covers[1]?.stat === max);
  if (pair) {
    const [low, high] = [of(covers[0]), of(covers[1])];
    if (!low && !high) return undefined;
    return `${low ? rangeText(low) : covers[0].value}-${high ? rangeText(high) : covers[1].value}`;
  }
  for (const s of covers) {
    const r = of(s);
    if (r) return rangeText(r);
  }
  return undefined;
}

// The stats D2's description puts together in its own code: an element's min and max damage on one line.
const DAMAGE_PAIRS: [min: string, max: string, one: string, range: string][] = [
  ['mindamage', 'maxdamage', 'strModMinDamage', 'strModMinDamageRange'],
  ['firemindam', 'firemaxdam', 'strModFireDamage', 'strModFireDamageRange'],
  ['lightmindam', 'lightmaxdam', 'strModLightningDamage', 'strModLightningDamageRange'],
  ['magicmindam', 'magicmaxdam', 'strModMagicDamage', 'strModMagicDamageRange'],
  ['coldmindam', 'coldmaxdam', 'strModColdDamage', 'strModColdDamageRange'],
];

/**
 * The item's D2 stats as D2 lists them, highest descpriority first, at character level `clvl`: min and max damage of
 * an element as one line, Enhanced Damage as one, all four resistances or attributes alike as one (dgrp). Empty
 * without the tables.
 */
export function describeStats(rolled: ItemStat[], clvl: number, ranges?: ReadonlyMap<string, [number, number]>, left?: ChargesLeft): StatLine[] {
  if (!data) return [];
  const d = data;
  const stats = sumAlike(rolled);
  const lines: StatLine[] = [];
  const used = new Set<ItemStat>();
  const find = (stat: string) => stats.find((s) => s.stat === stat && !used.has(s));
  const priority = (...names: string[]) => Math.max(...names.map((n) => d.stats[n]?.priority ?? 0));
  const add = (text: string, covers: ItemStat[], cls?: ClassName) => {
    for (const s of covers) used.add(s);
    const inert = !covers.some((s) => hasEffect(s, stats));
    const range = ranges && lineRange(covers, ranges);
    lines.push({ text, priority: priority(...covers.map((s) => s.stat)), inert, ...(cls && { cls }), ...(range && { range }) });
  };

  // Enhanced Damage: +N% to both the weapon's min and max.
  const maxPct = find('item_maxdamage_percent');
  const minPct = find('item_mindamage_percent');
  if (maxPct && minPct && maxPct.value === minPct.value) add(`+${maxPct.value}% ${d.strings.strModEnhancedDamage}`, [maxPct, minPct]);
  // The max with no min beside it is D2's dmg% too (HOR-9198): a magic affix group's second stat, kept as its max alone
  // (craft.ts affixLine, a group's `also`: Attack Rating and Enhanced Damage, on a weapon or a quiver). D2's dmg% sets
  // both alike, and it does here what Enhanced Damage does (enhancedDamage, both ends), so it reads as D2 words dmg%:
  // ItemStatCost.txt's descval 0 for item_maxdamage_percent gives its string with no number.
  else if (maxPct && !minPct) add(`+${maxPct.value}% ${d.strings.strModEnhancedDamage}`, [maxPct]);
  for (const [minStat, maxStat, one, range] of DAMAGE_PAIRS) {
    const min = find(minStat);
    const max = find(maxStat);
    if (!min || !max) continue;
    const text = min.value === max.value ? format(d.strings[one], min.value) : format(d.strings[range], min.value, max.value);
    // The cold length goes with it unshown.
    add(text, [min, max, ...(minStat === 'coldmindam' ? [find('coldlength')].filter((s) => !!s) : [])]);
  }
  // Poison: 256ths of a point a frame over its length, as the dose in all and the seconds it lasts.
  const pMin = find('poisonmindam');
  const pMax = find('poisonmaxdam');
  const pLen = find('poisonlength');
  if (pMin && pMax && pLen) {
    const [lo, hi] = [pMin, pMax].map((s) => Math.round((s.value * pLen.value) / 256));
    const seconds = Math.round(pLen.value / 25);
    add(lo === hi ? format(d.strings.strModPoisonDamage, lo, seconds) : format(d.strings.strModPoisonDamageRange, lo, hi, seconds), [pMin, pMax, pLen]);
  }
  // A whole group alike: "All Resistances +20", "+5 to all Attributes".
  for (const [id, group] of Object.entries(d.groups)) {
    const members = Object.entries(d.stats).filter(([, desc]) => desc.group === Number(id));
    const found = members.map(([name]) => find(name));
    if (!found.every((s) => s && s.value === found[0]!.value)) continue;
    const v = found[0]!.value;
    const str = (v < 0 && group.neg) || group.pos;
    const text = group.func === 19 ? format(str, v) : group.val === 2 ? `${str} ${signed(v)}` : `${signed(v)} ${str}`;
    add(text, found as ItemStat[]);
  }
  for (const s of stats) {
    if (used.has(s)) continue;
    const desc = Object.hasOwn(d.stats, s.stat) ? d.stats[s.stat] : undefined;
    const line = desc && describeStat(s, desc, clvl, left);
    if (line) add(line.text, [s], line.cls);
    else used.add(s);
  }
  // A stable sort: equals keep the order they were rolled in.
  return lines.sort((a, b) => b.priority - a.priority);
}

/** A D2 string the item box writes itself ("Defense:", "Required Level:"), or '' without the tables. */
export function itemString(key: string) {
  return data?.strings[key] ?? '';
}
