// D2 1.14d's weapon recipe for the physical part of the skills that strike with the weapon (HOR-6337 step A,
// docs/design/2026-11-04-weapon-recipe-spec.md), as D2Game's damage pass builds it (SUnitDmg.cpp
// DAMAGE_CalculatePhysicalDamage):
//
//  - the weapon's average damage, raised by its own Enhanced Damage (itemstatcost op 13), gear's +damage added (Player.blow d2);
//  - times one sum of percentages: the pool (Strength's and Dexterity's bonus by the weapon, the masteries and the
//    auras, gear's +% Damage: combat.ts physicalPool), the Enhanced Damage worn off the weapon, the skill's own +% at
//    its D2 level and its physical synergies at D2's value (World.weaponSynergy), floored at D2's −90%;
//  - the skill's own flat damage after the sum, then its share of the weapon (skills.txt SrcDam, of 128);
//  - in this game's life, LIFE_PER_HP times D2's, as monsters have LIFE_PER_HP times D2's life.
//
// Gear's own fire, cold, lightning and magic are D2's, flat (HOR-8656, the spec's step B: gearElements): their average
// times the skill's share of the weapon and their element's pool, never the physical sum. What skills add, the holy
// auras, Enchant and Fire Claws, stays as it was (the owner, 4 Nov: physical made to matter, no class nerfed; flat, the
// Paladin fell to x0.35): each its share of the skill's blow before the recipe (WeaponPart.old) times attackPower, on
// top of the physical hit.
//
// A skill's physical part is no blow of its own any more: it's D2's percentage at the card's D2 level (gearHooks.ts
// d2Level), gear's +skills adding levels at the class's weapon rate (d2Damage.ts weaponGearD2Levels). A crit doubles the physical
// part alone (strikes.ts critPart), the split by element is the hit's own (combat.ts noteRecipeShares). Spells, and a
// skill's own elemental payload (Lightning Fury's forks, the arrows' bursts, Vengeance's parts), keep their own model.
import { LIFE_PER_HP } from './bestiary.ts';
import { weaponGearD2Levels } from './classes/d2Damage.ts';
import type { ClassName } from './classes/kit.ts';
import { attackPower, elementPool, noteLeftShare, noteRecipeShares, physicalPool, type Caster } from './combat.ts';
import { noteWeaponRead } from './weaponBlows.ts';
import { d2Level } from './gearHooks.ts';
import { castRateCap, fcrSpeed, softRate, useWeaponShare } from './fcr.ts';
import { attackAddsOf, startingWeaponAverage, startingWeaponDamage, startingWeaponSpeed } from './items.ts';
import type { Element, Player, World } from './types.ts';

/** The classes whose weapon skills strike with D2's recipe, as each is built (HOR-6337). */
export const D2_RECIPE: ReadonlySet<ClassName> = new Set<ClassName>(['barbarian', 'paladin', 'druid', 'assassin', 'amazon']);

/** Whether `player`'s weapon skills strike with D2's recipe: a class in D2_RECIPE, never its hireling (merc.ts mercBlow). */
export const d2Recipe = (player: Pick<Player, 'cls' | 'hireling'>) => D2_RECIPE.has(player.cls) && !player.hireling;

/** D2's floor on the percentage sum (DAMAGE_CalculatePhysicalDamage): −90%. */
const SUM_FLOOR = -0.9;

/** What one weapon skill's hit adds to the weapon, D2's skills.txt for it at its D2 level. */
export interface WeaponPart {
  /** Its own +% damage (skills.txt calc), as a share: 1.85 is +185%. Its synergies come from World.weaponSynergy. */
  percent: number;
  /** Its own flat physical damage in D2's points, added after the sum (Bash's +1 a level). */
  flat?: number;
  /** Its share of the weapon, skills.txt SrcDam: 128 is all of it, Strafe's 96 three quarters. */
  srcDam?: number;
  /** Its synergies' share in place of World.weaponSynergy (Vengeance's weapon blow: none, D2's raise its elements). */
  synergy?: number;
  /**
   * Its blow before D2's recipe, the number attackPower multiplied (Zeal's zealDamage at its level, Passion's 36 times
   * its evolvedScale): what skills add (the holy auras, Enchant, Fire Claws) rides it as before, each its share of it
   * (WeaponPart's header). 0 or unset, none of theirs; gear's own elements are flat either way (HOR-8656).
   */
  old?: number;
}

/**
 * The skills D2 deals their physical part apart from the offensive pass (hit flag 1), so no critical strike reaches
 * them (HOR-6337, the owner's call of 4 Nov: D2's rules): Impale, Sacrifice, Smite, Vengeance and the kicks, and the
 * game's evolutions of them.
 */
const NO_CRIT: ReadonlySet<string> = new Set(['impale', 'sacrifice', 'bloodrise', 'smite', 'almaNegra', 'vengeance', 'rusthandle', 'dragonTalon', 'dragonTail', 'dragonFlight']);
/** Whether skill `source`'s hits are never critical under D2's recipe (NO_CRIT): its hero's class's recipe. */
export const neverCrits = (player: Pick<Player, 'cls' | 'hireling'>, source: string | null | undefined) => !!source && d2Recipe(player) && NO_CRIT.has(source);

/** A hand's weapon's D2 average (Player.blow d2), the class's starting weapon's without one, times weaponTimes. */
function weaponOf(player: Player, blow: Player['blow']) {
  const d2 = blow?.d2;
  return (d2 && d2.physical > 0 ? d2.physical : startingWeaponAverage(player.cls)) * weaponTimes;
}

let weaponTimes = 1;
/**
 * `read` with every weapon's damage `k` times its own: whether a skill strikes with the weapon (upgrades.ts
 * damageAttribute, AUTO STATS's stat), as it raises Player.weaponDamage for the skills outside the recipe.
 */
export function withWeaponTimes<T>(k: number, read: () => T): T {
  const was = weaponTimes;
  weaponTimes = k;
  try {
    return read();
  } finally {
    weaponTimes = was;
  }
}

/**
 * One hit of a weapon skill, in this game's life: D2's physical hit and today's elements on it, the right hand's (a left
 * hand's blow is this times combat.ts leftHand, strikes.ts asLeftHand). Notes the hit's split by element for its skill
 * (combat.ts noteRecipeShares) and, with a weapon in each hand, the left hand's share of the right's.
 */
export function weaponHit(world: Caster, part: WeaponPart): number {
  const { player } = world;
  const source = (world as Partial<Pick<World, 'source'>>).source;
  // A weapon skill's hit: what measures a skill sees it reads the weapon's (weaponBlows.ts, HOR-8116).
  noteWeaponRead();
  const offED = player.blow?.d2?.offED ?? 0;
  const sum = Math.max(SUM_FLOOR, physicalPool(player) - 1 + offED + part.percent + (part.synergy ?? world.weaponSynergy ?? 0));
  const share = (part.srcDam ?? 128) / 128;
  // Today's blow, the elements' base: what attackPower made of the skill's own number (WeaponPart.old).
  const old = part.old ? part.old * attackPower(world, 'physical') : 0;
  const physical = (blow: Player['blow']) => (weaponOf(player, blow) * (1 + sum) + (part.flat ?? 0)) * share * LIFE_PER_HP;
  // Gear's elements flat, as D2's (HOR-8656): each hand's own, its share of the weapon, by its element's pool.
  const flat = (blow: Player['blow']) => gearElements(player, blow, share);
  const adds = attackAddsOf(player);
  const right = withElements(physical(player.blow), flat(player.blow), old, player.blow, adds);
  // The left hand's: its own weapon on the same sum, its own gear's elements, and what skills add on today's left-hand
  // blow (items.ts offhandShare).
  const left = player.leftHand ? withElements(physical(player.leftHand.blow), flat(player.leftHand.blow), old * (player.offhand ?? 1), player.leftHand.blow, adds) : undefined;
  if (source) noteRecipeShares(player, source, right.shares, left?.shares);
  if (left && right.total > 0) noteLeftShare(player, left.total / right.total);
  return right.total;
}

/**
 * The character screen's Weapon Damage (HOR-8649): each hand's weapon damage in D2's points as D2's screen shows a plain
 * attack, its two ends whole, rounded down. The weapon's (half again if ethereal), its own Enhanced Damage on it and
 * gear's +Minimum and +Maximum Damage added (Player.blow d2), times weaponHit's percentage sum without a skill's part:
 * Strength's and Dexterity's bonus by the weapon, the masteries, gear's and shrines' +% Damage and the Enhanced Damage
 * worn off the weapon. A weapon skill's hit is this with its own +% in the sum, in this game's life. The class's
 * starting weapon's with no weapon held. The left hand's only with a weapon in each.
 */
export function weaponDamageRange(player: Player): { right: [number, number]; left?: [number, number] } {
  const sum = Math.max(SUM_FLOOR, physicalPool(player) - 1 + (player.blow?.d2?.offED ?? 0));
  const ends = (blow: Player['blow']): [number, number] => {
    const d2 = blow?.d2;
    const [min, max] = d2 && d2.physical > 0 ? [d2.min ?? d2.physical, d2.max ?? d2.physical] : startingWeaponDamage(player.cls);
    return [Math.floor(min * (1 + sum)), Math.floor(max * (1 + sum))];
  };
  return { right: ends(player.blow), ...(player.leftHand && { left: ends(player.leftHand.blow) }) };
}

/**
 * Gear's elements on a hand's weapon hit, D2's (HOR-8656, the spec's step B): each element's flat average from the gear
 * that hand counts (Player.blow elements: fire, cold, lightning and magic; poison is the blow's poison, never a share),
 * times the skill's share of the weapon (SrcDam / 128), times its element's pool (combat.ts elementPool: its mastery and
 * Energy's share) and gear's and shrines' +% Damage, which every element takes here, in this game's life. Never the
 * physical sum: D2's elements take no Strength and no skill +%. Until HOR-8656 each was its share of the skill's old blow
 * over the physical part, so a better weapon shrank them and a Berserker Axe's lightning 1-300 added 23% of D2's.
 */
function gearElements(player: Player, blow: Player['blow'], share: number): Partial<Record<Element, number>> {
  const out: Partial<Record<Element, number>> = {};
  for (const [element, v] of Object.entries(blow?.elements ?? {}) as [Element, number][]) {
    if (v > 0) out[element] = v * share * player.might * elementPool(player, element) * LIFE_PER_HP;
  }
  return out;
}

/**
 * A hand's `physical` hit with its gear's `flat` elements and what skills add riding today's blow `old` beside it, and
 * the split by element.
 */
function withElements(physical: number, flat: Partial<Record<Element, number>>, old: number, blow: Player['blow'], adds: Partial<Record<Element, number>>) {
  const elements: Partial<Record<Element, number>> = {};
  let elemental = 0;
  const add = (element: Element, v: number) => {
    if (!(v > 0)) return;
    elements[element] = (elements[element] ?? 0) + v;
    elemental += v;
  };
  // Today's blow `old` over one base's damage (items.ts AURA_REFERENCE_AVERAGE) and what skills add: each one's share
  // of it (HOR-8818, HOR-9040). Taken over the whole blow, an ethereal base, gear's +damage and its elements each shrank
  // what the auras added, and over the worn base's damage a bigger base did, so deep in gear's +skills, where the
  // aura's part outgrows the weapon's, a better weapon or a damage charm lowered the hit.
  let whole = blow?.rides ?? blow?.physical ?? 0;
  for (const v of Object.values(adds)) if ((v ?? 0) > 0) whole += v!;
  const riding = (v: number | undefined) => (old > 0 && whole > 0 ? (old * (v ?? 0)) / whole : 0);
  // Gear's elements: D2's, flat (gearElements), whatever the skill's old blow was.
  for (const [element, v] of Object.entries(flat) as [Element, number][]) add(element, v);
  // What skills add (the holy auras, Enchant, Fire Claws) rides today's blow alone, the same number to the digit as
  // before HOR-8656, which left them so (the spec's record: flat, the Paladin fell to x0.35).
  for (const [element, v] of Object.entries(adds) as [Element, number][]) add(element, riding(v));
  const total = physical + elemental;
  const split = elemental > 0 && total > 0 ? (Object.fromEntries(Object.entries(elements).map(([e, v]) => [e, v / total])) as Partial<Record<Element, number>>) : undefined;
  return { total, shares: split };
}

/**
 * A skill's D2 level for its percentage: its card's share of D2's 20 points (a skill of `maxLevel`; an evolution's one
 * level is 20), and gear's +skills at the class's weapon-skill rate (World.skillBonus, d2Damage.ts weaponGearD2Levels,
 * HOR-8656). An item's charge or proc casts at its own D2 level (World.castD2, gearSkills.ts cast), as D2's.
 */
export function d2SkillLevel(world: Caster, level: number, maxLevel: number) {
  const charge = (world as Partial<Pick<World, 'castD2'>>).castD2;
  if (charge !== undefined) return charge;
  return d2Level(Math.min(level, maxLevel), maxLevel) + (world.skillBonus ?? 0) * weaponGearD2Levels(world.player.cls);
}

/** skills.txt's ln: `base` at level 1 and `perLevel` more each level past it, as a share (Frenzy's 90, 5: 0.9 at 1). */
export const lnShare = (base: number, perLevel: number, level: number) => (base + perLevel * (level - 1)) / 100;

/**
 * Her weapon skills' attack rate (HOR-6337 step C, the owner, 4 Nov: weapon speed and attack speed matter for what D2
 * counts as weapon attacks), as fcr.ts's cast rate is built: 100 plus her speed pool through its curve (fcrSpeed), less
 * the held weapon's speed (weapons.txt WSM, Player.weaponSpeed: a Phase Blade's −30 adds 30, an Ettin Axe's 10 takes
 * 10; the class's starting weapon's with none held), as D2 adds them (Units.cpp UpdateAnimSpeed). Her pool is her cast
 * rate's with gear's own Faster Cast Rate left out, as D2's speeds spells alone, and gear's Increased Attack Speed whole
 * where the cast rate takes half (items.ts ATTACK_SPEED_CAST_RATE): the speed card, the mana lines and Meditation stay,
 * this game's hastes of every skill. Breakpoints have no frames to fall on here, as the cast rate's.
 */
export function attackRate(player: Pick<Player, 'cls' | 'weaponSpeed' | 'ias' | 'fcr' | 'gearFcr'>) {
  const pool = (player.fcr ?? 0) - (player.gearFcr ?? 0) + (player.ias ?? 0) / 2;
  const speed = player.weaponSpeed ?? startingWeaponSpeed(player.cls);
  return Math.max(15, 100 / fcrSpeed(pool) - speed);
}

/**
 * The share of its time a weapon skill's swing and recharge take for her (HOR-6337 step C): the class's own hastes
 * (Player.castSpeed past its cast rate: Fanaticism, Frenzy, Burst of Speed, the wereforms) at her attack rate in the
 * cast rate's place, through the soft cap every class's weapon attacks take (the owner, 4 Nov: attack speed split from
 * cast rate, so its cap rises): in full to 200 (Charsi's ranks raising it, castRateCap), at half past it, never past 250,
 * as fcr.ts softRate gives the casters' cast rate. A class's spells keep its own cap (castShare).
 */
export function attackShare(player: Player) {
  const hastes = player.castSpeed / (player.fcrSpeed ?? 1);
  return 100 / softRate(attackRate(player) / hastes, castRateCap(player), true);
}

/** Whether skill `id`'s swings take her attack rate (attackShare): a weapon skill under D2's recipe (SkillDef.growth). */
export const attacksWith = (player: Player, def: { growth?: unknown }) => d2Recipe(player) && def.growth !== undefined;
useWeaponShare((p, def) => (attacksWith(p, def) ? attackShare(p) : null));

/**
 * A weapon skill's own +% damage as its card words it, D2's way ("+185%"): `share` (lnShare's) whole, signed, as D2's
 * skill text gives its Damage line.
 */
export const weaponBonus = (share: number) => `${share < 0 ? '-' : '+'}${Math.round(Math.abs(share) * 100)}%`;

/** skills.txt's ln at a card's D2 level (no gear): its card's share of D2's 20 points (gearHooks.ts d2Level). */
export const cardShare = (base: number, perLevel: number, level: number, maxLevel: number) => lnShare(base, perLevel, d2Level(Math.min(level, maxLevel), maxLevel));
