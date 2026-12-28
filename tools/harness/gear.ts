/**
 * What the harness's hero makes of the gear she finds, with --equip (HOR-282; matrix.ts, kite.ts, driver.ts): the worth
 * of a worn set, the carried item that most raises it, and the record of what she wears. Pure, so the tests run it as it
 * is; the driver imports it into the page from the dev server, so it works on the game's own items module.
 *
 * Worth is tools/loot-ladder.ts's: the set's gearTotals, weighted in tenths of a level-up pick (WEIGHTS), as the loot
 * ladder scores a drop. A caster's spells take nothing from the stats only weapon strikes use (ATTACK_ONLY), so for
 * her they count nothing: a Sorceress doesn't trade a +1 Lightning wand for a sword. The stats a build's gear is chosen
 * for (HOR-962: +skills, Faster Cast Rate, life, leech, Crushing Blow) she weighs by what they do in play (ROLE).
 *
 * Gear works from its D2 Required Level (HOR-451): she picks what to wear by what it gives once on, as a player wears
 * the better item and waits for it, since nothing stops her wearing it; the record counts only what works at her level.
 */
import type { ClassName } from '../../src/game/classes/kit.ts';
import { classSkillStat, SKILL_PAGES, treeStat } from '../../src/game/classes/trees.ts';
import { DIFFICULTY, type Difficulty } from '../../src/game/difficulty.ts';
import { castShare, fcrSpeed } from '../../src/game/fcr.ts';
import { CHARMS, roomFor } from '../../src/game/itemGrid.ts';
import { activeGear, canDualWield, canEquip, CARRY_ONE, displacedBy, equipSlotFor, gearTotals, heldType, isCharm, isItemType, itemKind, itemSize, requiredLevel, weaponTypeOf, type EquipSlot, type Item, type StatTotals } from '../../src/game/items.ts';
import { PASSIVES } from '../../src/game/upgrades.ts';
import { LIFE_SCALE, lifePerVitality } from '../../src/game/life.ts';
import { LADDER_LEVEL, worth } from '../loot-ladder.ts';

/**
 * The stats only a weapon strike uses (items.ts applyGear: weaponDamage, and strikes.ts's hit properties on physical
 * hits), which a caster leaves out of her gear's worth.
 */
export const ATTACK_ONLY = ['attackDamage', 'attackRating', 'deadlyStrike', 'crushingBlow', 'openWounds', 'lifeLeech'] as const;

export type Worn = Partial<Record<EquipSlot, Item>>;

/** The game's Required Level (HOR-451), for the driver's record, which reaches the game through this module. */
export { requiredLevel };

/**
 * How the harness weighs the stats a build's gear is chosen for (HOR-962), in the loot ladder's tenths of a pick, by
 * what each does in play (items.ts applyGear) rather than the ladder's flat WEIGHTS. Offered every unique, the flat
 * weights dressed casters in Veil of Steel, Peasant Crown and Leviathan over Shako, Mara's and Vipermagi.
 *
 * - **+skills.** +1 to all skills raises every skill and passive a build has learned, up to twelve, where a pick
 *   raises one: a caster's whole damage, 100 (ten picks, its levels landing on skills already high); a fighter's
 *   skills lean on his weapon, 50. A tree is about a third of that, and +1 to an element's skills (a caster's fire or
 *   cold skills) 20. A single skill stays the ladder's 5.
 * - **Faster Cast Rate** (Increased Attack Speed and Mana Stolen are part of it, gearTotals) speeds every recharge and
 *   swing (fcr.ts castShare), so a point of the rate it gives is a point of damage, 2.5, through D2's diminishing curve
 *   (fcrSpeed): 20% is worth 43, 100% 136, not five times as much. Past 200% (a rate of 200) a caster's counts at half, as
 *   castShare has it (HOR-4166): 400% is worth 279, where 200% is 250; a Paladin's, a Barbarian's or an Amazon's stops there.
 * - **Life** is the hero's: a gear point is LIFE_SCALE of hers, a Vitality point her class's life per point
 *   (life.ts: a Sorceress 4, a Barbarian 8), each of hers 0.5 as a Vitality pick's 20 is 10.
 * - **A fighter** values Life Stolen at 4 a percent (his blows heal him in the horde), Crushing Blow at 3 (a quarter of
 *   a monster's life on a chance, strikes.ts). **A caster** leaves Strength out with the strike stats: it raises
 *   physical damage alone (applyGear).
 */
export const ROLE = {
  caster: { allSkills: 100, tree: 30, element: 20, fcr: 2.5, lifeLeech: 0, crushingBlow: 0 },
  fighter: { allSkills: 50, tree: 15, element: 10, fcr: 2.5, lifeLeech: 4, crushingBlow: 3 },
};
/** A hero's point of life, as a Vitality pick's 20 is a pick (loot-ladder.ts WEIGHTS). */
const HERO_LIFE = 0.5;

/**
 * Resistances as a player weighs them past Normal (HOR-2215, matrix.ts --gear-resists): by the life they're worth
 * against their element on the difficulty, where the loot ladder counts a point 0.5, a point of life, whatever the
 * difficulty. On Hell's -100 a point is worth some 3 of a 1,200-life hero's life against its element, and more as her
 * resistance nears its cap. Unset, the ladder's.
 */
export interface ResistContext {
  difficulty: Difficulty;
  /** Her life now. */
  life: number;
}

/** The four elements' resistances, and the share of a hero's damage each is weighed against: a quarter each. */
const RESISTS = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'] as const;
const RESIST_SHARE = 1 / RESISTS.length;
/** D2's resistance cap (no gear here raises it). */
const RESIST_CAP = 75;

/**
 * What a set's resistances are worth (ResistContext): for each element, the life it adds against that element's share
 * of her damage, a life point HERO_LIFE. At resistance r (her gear's plus the difficulty's ResistPenalty, capped at
 * 75, floored at -100) she takes (100 - r)% of it, so her life counts 100 / (100 - r) times against it.
 */
export function resistWorth(totals: Partial<Record<string, number>>, ctx: ResistContext): number {
  const penalty = DIFFICULTY[ctx.difficulty].resistPenalty;
  const times = (r: number) => 100 / (100 - Math.max(-100, Math.min(RESIST_CAP, r)));
  let life = 0;
  for (const stat of RESISTS) life += ctx.life * RESIST_SHARE * (times((Number(totals[stat]) || 0) + penalty) - times(penalty));
  return life * HERO_LIFE;
}

/**
 * What a worn set is worth to `cls`: loot-ladder.ts worth over its gearTotals for the rest, the stats ROLE weighs by
 * what they do in play, and attack-only stats (and Strength) left out for a caster. With a weapon in each hand (HOR-374)
 * its Attack Damage is the two hands' mean: the two-weapon skills strike with each in turn.
 */
export function gearWorth(worn: Worn, cls: ClassName, caster: boolean, passives: Partial<Record<string, number>> = {}, resists?: ResistContext, charms: readonly Item[] = []): number {
  // The Charms window's too (HOR-1367), as the game counts them.
  const totals = gearTotals(worn, charms);
  return totalsWorth(handsMean(totals), cls, caster, resists) + masteryWorth(totals, cls, passives);
}

/** A level-up pick, in the worth's tenths of one (loot-ladder.ts WEIGHTS). */
const PICK = 10;

/**
 * What the weapon in hand is worth to the masteries the build holds (HOR-1102): each counts with its own kind of
 * weapon alone (PassiveDef.weapon), so the weapon is worth the levels of the held one of its kind, a pick each, as a
 * Barbarian with Axe Mastery 5 keeps to axes.
 */
function masteryWorth(totals: StatTotals, cls: ClassName, passives: Partial<Record<string, number>>) {
  const type = heldType({ cls, weaponType: weaponTypeOf(totals) });
  let levels = 0;
  for (const [id, level] of Object.entries(passives)) {
    const weapon = PASSIVES[id as keyof typeof PASSIVES]?.weapon;
    if (weapon && level && isItemType(type, weapon)) levels += level;
  }
  return levels * PICK;
}

/**
 * Whether passive `id` is a weapon mastery for another kind of weapon than the one `worn` holds (HOR-1102): it gives
 * nothing as she is, as a D2 player reads off its card ("With a polearm: ...").
 */
export function offWeapon(id: string, cls: ClassName, worn: Worn): boolean {
  const weapon = PASSIVES[id as keyof typeof PASSIVES]?.weapon;
  return !!weapon && !isItemType(heldType({ cls, weaponType: weaponTypeOf(gearTotals(worn)) }), weapon);
}

/** What gear totals are worth to `cls` as a caster or a fighter (gearWorth). */
export function totalsWorth(totals: Partial<Record<string, number>>, cls: ClassName, caster: boolean, resists?: ResistContext): number {
  const role = caster ? ROLE.caster : ROLE.fighter;
  const own = [...SKILL_PAGES.map((page) => treeStat(cls, page)), classSkillStat(cls)];
  const t = (stat: string) => Number(totals[stat]) || 0;
  const leaveOut = [...(caster ? CASTER_LEAVES_OUT : []), ...ROLE_STATS, ...own, ...(resists ? RESISTS : [])];
  let score = worth(totals, cls, leaveOut);
  if (resists) score += resistWorth(totals, resists);
  score += (t('allSkills') + t(classSkillStat(cls))) * role.allSkills;
  for (const page of SKILL_PAGES) score += t(treeStat(cls, page)) * role.tree;
  score += (t('fireSkills') + t('coldSkills') + t('lightningSkills')) * role.element;
  score += role.fcr * 100 * (1 / castShare({ castSpeed: fcrSpeed(t('fcr')), cls }) - 1);
  const vitality = t('vitality') + perLevel(t('vitalityPerLevel'));
  const life = t('life') * LIFE_SCALE + vitality * lifePerVitality(cls) + perLevel(t('lifePerLevel')) * LIFE_SCALE;
  score += life * HERO_LIFE;
  score += t('lifeLeech') * role.lifeLeech + t('crushingBlow') * role.crushingBlow;
  return score;
}

/** The stats ROLE weighs instead of the loot ladder (totalsWorth), and what a caster leaves out beside ATTACK_ONLY. */
const ROLE_STATS = ['allSkills', 'fireSkills', 'coldSkills', 'lightningSkills', 'fcr', 'life', 'vitality', 'vitalityPerLevel', 'lifePerLevel', 'lifeLeech', 'crushingBlow'];
const CASTER_LEAVES_OUT: readonly string[] = [...ATTACK_ONLY, 'strength'];

/** A per-level stat's eighths at the ladder's mid-run level (items.ts levelledTotals rounds down the same way). */
const perLevel = (eighths: number) => Math.floor((eighths * LADDER_LEVEL) / 8);

function handsMean(t: StatTotals): Record<string, number> {
  const totals = t as Record<string, number>;
  return t.offhandAttackDamage === undefined ? totals : { ...totals, attackDamage: (t.attackDamage + t.offhandAttackDamage) / 2 };
}

/**
 * `worn` with `item` put on, as the game's equip action puts it (Game.ts gearActions equip), or in `at` (a dual
 * wielder's weapon in either hand).
 */
export function wearing(worn: Worn, item: Item, cls: ClassName, at?: EquipSlot): { set: Worn; slot: EquipSlot } {
  const slot = at ?? equipSlotFor(item, worn, cls);
  const set: Worn = { ...worn };
  for (const s of [slot, ...displacedBy(item, worn, cls, slot)]) delete set[s];
  set[slot] = item;
  return { set, slot };
}

export interface Upgrade {
  item: Item;
  slot: EquipSlot;
  /** How much it raises the set's worth. */
  gain: number;
  /** The set's worth with it on. */
  worth: number;
}

/**
 * Whether `item` is no weapon, or a weapon of D2 item type `kind` (items.ts isItemType: a Flying Axe is a throwing axe,
 * and an axe). A build that names its weapon (builds.ts BuildDef.weapon) wears no other (HOR-4794: the boards' Throw
 * Barbarian kept Harmony, a Hydra Bow, over his axes, and his throws and blows read a third under the Whirlwind hero's).
 */
export function ofKind(item: Item, kind: string): boolean {
  if (item.type !== 'weapon') return true;
  const itype = itemKind(item)?.itype;
  return !!itype && isItemType(itype, kind);
}

/** Below this a swap isn't worth making: rolls of the same affix a point apart (a point of life is 1, totalsWorth). */
export const MIN_GAIN = 1;

/**
 * The carried item that most raises the worn set's worth, or null when none raises it by MIN_GAIN: one the class can
 * wear, in the slot the game would put it in (a ring in the first free ring slot, else the first), with what it takes
 * off (a shield for a two-handed weapon) off. `skip` leaves items out (ones already tried this time).
 */
export function bestUpgrade(
  worn: Worn,
  carried: Item[],
  cls: ClassName,
  caster: boolean,
  skip: (item: Item) => boolean = () => false,
  passives: Partial<Record<string, number>> = {},
  resists?: ResistContext,
  charms: readonly Item[] = [],
): Upgrade | null {
  const now = gearWorth(worn, cls, caster, passives, resists, charms);
  let best: Upgrade | null = null;
  for (const item of carried) {
    if (skip(item) || !canEquip(item, cls)) continue;
    // A weapon a dual wielder can hold in the left hand is tried in either (HOR-374).
    const hands: (EquipSlot | undefined)[] = canDualWield(item, cls) ? ['weapon', 'shield'] : [undefined];
    for (const at of hands) {
      const { set, slot } = wearing(worn, item, cls, at);
      const value = gearWorth(set, cls, caster, passives, resists, charms);
      const gain = value - now;
      if (gain >= MIN_GAIN && (!best || gain > best.gain)) best = { item, slot, gain, worth: value };
    }
  }
  return best;
}

/**
 * The charms for the Charms window (HOR-1367), of those in it and those carried: the bot's charm pass. Greedy, the most
 * worth a cell first, each kept only while it adds at least MIN_GAIN beside the gear and the charms already kept, and
 * only while the 5×4 window holds them as the game's first free cell lays them out (itemGrid.ts roomFor), Grand Charms
 * first, then Large, then Small. One Gheed's Fortune.
 */
export function bestCharms(
  worn: Worn,
  window: readonly Item[],
  carried: readonly Item[],
  cls: ClassName,
  caster: boolean,
  passives: Partial<Record<string, number>> = {},
  resists?: ResistContext,
): Item[] {
  const all = [...window, ...carried.filter(isCharm)];
  const cells = (item: Item) => itemSize(item)[1];
  const base = gearWorth(worn, cls, caster, passives, resists);
  const alone = new Map(all.map((item) => [item, gearWorth(worn, cls, caster, passives, resists, [item]) - base]));
  const order = [...all].sort((a, b) => alone.get(b)! / cells(b) - alone.get(a)! / cells(a));
  const kept: Item[] = [];
  const fits = (set: Item[]) => {
    const laid: Item[] = [];
    for (const item of [...set].sort((a, b) => cells(b) - cells(a))) {
      const at = roomFor(laid, item, CHARMS);
      if (!at) return false;
      laid.push({ ...item, at });
    }
    return true;
  };
  let worth = base;
  for (const item of order) {
    if (CARRY_ONE.has(item.name) && item.rarity === 'unique' && kept.some((k) => k.rarity === 'unique' && k.name === item.name)) continue;
    const set = [...kept, item];
    if (!fits(set)) continue;
    const value = gearWorth(worn, cls, caster, passives, resists, set);
    if (value - worth < MIN_GAIN) continue;
    kept.push(item);
    worth = value;
  }
  return kept.sort((a, b) => cells(b) - cells(a));
}

/** One worn item in the run's record. */
export interface WornItem {
  slot: string;
  name: string;
  base: string;
  rarity: string;
  /** What the set loses without it: nothing while it waits for her level. */
  worth: number;
  /** Its D2 Required Level (HOR-451), and whether her level has reached it. */
  req: number;
  active: boolean;
  /** Its stats that count, most worth first: 'life 36', 'skilltab3 1'. */
  stats: string[];
}

/** What she wears at a moment (an act's start): the set's worth and each item. */
export interface GearSnapshot {
  worth: number;
  items: WornItem[];
}

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * The record of a worn set at character level `level`: its worth (what of it works there, HOR-451), and each item's
 * share of it and the stats that make it.
 */
export function wornRecord(worn: Worn, cls: ClassName, caster: boolean, level = 99): GearSnapshot {
  const on = activeGear(worn, level, cls);
  const total = gearWorth(on, cls, caster);
  const items = (Object.entries(worn) as [EquipSlot, Item][])
    .filter(([, item]) => item)
    .map(([slot, item]) => {
      const without: Worn = { ...on };
      delete without[slot];
      const totals = gearTotals({ [slot]: item }) as Record<string, number>;
      const stats = Object.entries(totals)
        .filter(([, v]) => typeof v === 'number' && v !== 0)
        .map(([stat, v]) => ({ stat, v, w: totalsWorth({ [stat]: v }, cls, caster) }))
        .filter((s) => s.w !== 0)
        .sort((a, b) => Math.abs(b.w) - Math.abs(a.w))
        .slice(0, 5)
        .map((s) => `${s.stat} ${round(s.v)}`);
      const req = requiredLevel(item, cls);
      return { slot, name: item.name, base: item.base, rarity: item.rarity, worth: round(total - gearWorth(without, cls, caster)), req, active: req <= level, stats };
    });
  return { worth: round(total), items };
}
