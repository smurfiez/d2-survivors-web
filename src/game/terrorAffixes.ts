// The Terror tiers' affixes (HOR-548, HOR-531's spec §2.2): D2's monster mods given to a whole tier run, as D2R 3.0
// rolls one enchant a game. Each one is a mod phase-2 already built (HOR-455: enemies.ts MODS, randomUniques.ts,
// monsterAuras.ts); a tier only says who carries it:
//  - every elite pack: its champions and its unique, as one more of its own mods (an elite that rolled the mod itself
//    doesn't take it twice), and a unique's minions what D2 passes on to them (randomUniques.ts minionMods);
//  - from tier 6 the horde too, only what a minion's mods do (MINION_MODS), at the minion share (enemies.ts
//    ENCHANT_SHARE);
//  - Possessed: every champion pack is Possessed; More Elite Packs: levels.txt's MonUMin/MonUMax ×1.5;
//  - an aura (Might, Fanaticism, Conviction or Holy Freeze): every unique bears it, in place of its own;
//  - the hero penalties, the survivors twist: less healing (Replenish Life and potions -40%), and no potions in the belt
//    (they're drunk as they're walked onto). The two count, and pay, as one affix.
//
// Each affix pays more gold drops by D2's NoDrop at /players 3, 5 and 7 (HOR-549, tierPay). The rest goes by the tier
// itself, so pushing deeper keeps paying where the affixes stop at 12 (HOR-5245): Magic Find, gold, experience and items.
//
// How many: 1 at tiers 1-2, 2 at 3-4, 3 at 5-7, 4 at 8-11 and 5 from 12; none twice, at most one aura and at most one
// Enchanted. An offer's affixes are rolled with it (terror.ts newOffer) and kept in the save, so the harness can fix
// them by seed or name them (?affixes=).
//
// Left open by the spec, and decided closest to D2: each kind of affix is equally likely, the three Enchanteds as one
// kind and the four auras as one (as D2R rolls one enchant, not one of each element), so an Enchanted or an aura isn't
// three or four times as common as Extra Strong. Act bosses take none: D2's act bosses carry no mods, nor do D2R's
// terrorized ones.
import { simRandom } from './simRandom.ts';
import { PIT } from './pit.ts';
import type { MonsterAuraId } from './monsterAuras.ts';
import { MINION_MODS, rollsOn, type RollsOn } from './randomUniques.ts';
import type { World } from './types.ts';

/** What an affix does, by who carries it (the header). */
type Kind = 'mod' | 'possessed' | 'packs' | 'aura' | 'hero';

export interface AffixDef {
  /** Its id in the save: monumod.txt's for a mod, the aura's skill, or the penalty's. */
  id: string;
  /** The first tier it rolls on. */
  from: number;
  kind: Kind;
  /** Its kind of roll: one of each at most for an Enchanted and an aura; the rest are each their own. */
  slot: string;
  /** What the title card, the HUD and the panel list, in D2's words. */
  name: string;
}

/** The pool, in the order the lists show them (the spec's table). */
export const AFFIXES: readonly AffixDef[] = [
  { id: 'strong', from: 1, kind: 'mod', slot: 'strong', name: 'Extra Strong' },
  { id: 'fast', from: 1, kind: 'mod', slot: 'fast', name: 'Extra Fast' },
  { id: 'curse', from: 1, kind: 'mod', slot: 'curse', name: 'Cursed' },
  { id: 'fire', from: 1, kind: 'mod', slot: 'enchanted', name: 'Fire Enchanted' },
  { id: 'cold', from: 1, kind: 'mod', slot: 'enchanted', name: 'Cold Enchanted' },
  { id: 'lightning', from: 1, kind: 'mod', slot: 'enchanted', name: 'Lightning Enchanted' },
  { id: 'manahit', from: 1, kind: 'mod', slot: 'manahit', name: 'Mana Burn' },
  { id: 'spectralhit', from: 2, kind: 'mod', slot: 'spectralhit', name: 'Spectral Hit' },
  { id: 'stoneskin', from: 2, kind: 'mod', slot: 'stoneskin', name: 'Stone Skin' },
  { id: 'multishot', from: 2, kind: 'mod', slot: 'multishot', name: 'Multiple Shots' },
  { id: 'possessed', from: 3, kind: 'possessed', slot: 'possessed', name: 'Possessed Champions' },
  { id: 'packs', from: 3, kind: 'packs', slot: 'packs', name: 'More Elite Packs' },
  { id: 'might', from: 4, kind: 'aura', slot: 'aura', name: 'Might Aura' },
  { id: 'fanaticism', from: 4, kind: 'aura', slot: 'aura', name: 'Fanaticism Aura' },
  { id: 'conviction', from: 4, kind: 'aura', slot: 'aura', name: 'Conviction Aura' },
  { id: 'holyFreeze', from: 4, kind: 'aura', slot: 'aura', name: 'Holy Freeze Aura' },
  { id: 'healing', from: 5, kind: 'hero', slot: 'hero', name: 'Healing -40%' },
  { id: 'nobelt', from: 7, kind: 'hero', slot: 'hero', name: 'No Potions in the Belt' },
];

const BY_ID = new Map(AFFIXES.map((a) => [a.id, a]));

/** The affix of `id`, or undefined for one this version doesn't know. */
export const affixOf = (id: string) => BY_ID.get(id);

/** More Elite Packs: levels.txt's MonUMin/MonUMax ×1.5 (elitePacks.ts packRate). */
export const MORE_PACKS = 1.5;
/** Healing -40%: what Replenish Life and a potion heal. A rejuvenation's full life too. */
export const LESS_HEALING = 0.6;
/** The tier the horde takes the tier's minion mods from. */
export const HORDE_FROM = 6;

/** How many affixes tier `tier` has: 1 at tiers 1-2, 2 at 3-4, 3 at 5-7, 4 at 8-11, and 5 from 12. */
export function affixCount(tier: number): number {
  return tier >= 12 ? 5 : tier >= 8 ? 4 : tier >= 5 ? 3 : tier >= 3 ? 2 : tier >= 1 ? 1 : 0;
}

/** How many affixes `ids` count as: the hero penalties together as one. */
export function countAffixes(ids: readonly string[]): number {
  const hero = ids.filter((id) => affixOf(id)?.kind === 'hero').length;
  return ids.length - hero + Math.min(1, hero);
}

type Random = () => number;

/** What can still roll beside `taken` on `tier`, by kind of roll: an Enchanted or an aura once, the penalties both. */
function open(tier: number, taken: readonly string[]): AffixDef[][] {
  const slots = new Map<string, AffixDef[]>();
  for (const a of AFFIXES) {
    if (a.from > tier || taken.includes(a.id)) continue;
    if ((a.slot === 'enchanted' || a.slot === 'aura') && taken.some((id) => affixOf(id)?.slot === a.slot)) continue;
    slots.set(a.slot, [...(slots.get(a.slot) ?? []), a]);
  }
  return [...slots.values()];
}

/**
 * Tier `tier`'s affixes, rolled with `random` (seeded for the harness): affixCount of them, each kind of roll equally
 * likely and each of its affixes then equally. A second hero penalty comes free (they count as one), so tier 7 on can
 * hold both. In the pool's order, as the lists show them. `kept`: affixes already rolled, which stay (terror.ts
 * keptOffer, HOR-2394), the rest rolled beside them.
 */
export function rollAffixes(tier: number, random: Random = simRandom, kept: readonly string[] = []): string[] {
  const taken: string[] = [...kept];
  const want = affixCount(tier);
  while (countAffixes(taken) < want) {
    const slots = open(tier, taken);
    if (!slots.length) break;
    const slot = slots[Math.min(slots.length - 1, Math.floor(random() * slots.length))];
    taken.push(slot[Math.min(slot.length - 1, Math.floor(random() * slot.length))].id);
  }
  return sorted(taken);
}

/** `ids` in the pool's order. */
const sorted = (ids: readonly string[]) => AFFIXES.filter((a) => ids.includes(a.id)).map((a) => a.id);

/**
 * Whether `ids` are affixes tier `tier` could have rolled: known, open by then, none twice, at most one Enchanted and
 * one aura, and as many as it has (the penalties as one). The save's check (terror.ts readTerrorRecord) and ?affixes='s.
 */
export function validAffixes(ids: unknown, tier: number): ids is string[] {
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) return false;
  if (new Set(ids).size !== ids.length) return false;
  const defs = ids.map(affixOf);
  if (defs.some((a) => !a || a.from > tier)) return false;
  for (const slot of ['enchanted', 'aura']) if (defs.filter((a) => a!.slot === slot).length > 1) return false;
  return countAffixes(ids) === affixCount(tier);
}

/**
 * ?affixes=strong,fire (config.ts): the affixes a test tier run names, known ones only, none twice, at most one
 * Enchanted and one aura, whatever the tier (a worst case for the harness may hold more than its count).
 */
export function namedAffixes(names: readonly string[]): string[] {
  const picked: string[] = [];
  for (const id of names) {
    const a = affixOf(id);
    if (!a || picked.includes(id)) continue;
    if ((a.slot === 'enchanted' || a.slot === 'aura') && picked.some((p) => affixOf(p)?.slot === a.slot)) continue;
    picked.push(id);
  }
  return sorted(picked);
}

// ——— Who carries them ———

/** The monster mods among `affixes`. */
const modsOf = (affixes: readonly string[]) => affixes.filter((id) => affixOf(id)?.kind === 'mod');

/**
 * An elite's mods on a tier with `affixes` (stage.ts: a champion pack's, a random unique's, a super unique's): its own,
 * then the tier's monster mods it hasn't, those that roll on its monster (`type`: Multiple Shots on shooters only,
 * randomUniques.ts rollsOn). A unique (`unique`) bears the tier's aura as Aura Enchanted ('aura', its aura the tier's:
 * tierAura).
 */
export function eliteMods(affixes: readonly string[], own: readonly string[], unique: boolean, type?: RollsOn): string[] {
  const extra = modsOf(affixes).filter((mod) => !own.includes(mod) && rollsOn(mod, type));
  if (unique && tierAura(affixes) && !own.includes('aura')) extra.push('aura');
  return extra.length ? [...own, ...extra] : [...own];
}

/** A horde monster's mods on tier `tier` with `affixes`: from HORDE_FROM, the tier's that a minion's mods do (MINION_MODS). */
export function hordeMods(affixes: readonly string[], tier: number, type?: RollsOn): string[] {
  if (tier < HORDE_FROM) return [];
  return modsOf(affixes).filter((mod) => MINION_MODS.includes(mod) && rollsOn(mod, type));
}

/** The aura every unique of the tier bears, in place of its own (monsterAuras.ts rollAura's `fixed`), or null. */
export function tierAura(affixes: readonly string[]): MonsterAuraId | null {
  const aura = affixes.find((id) => affixOf(id)?.kind === 'aura');
  return (aura as MonsterAuraId | undefined) ?? null;
}

/** Whether every champion pack of the tier is Possessed. */
export const allPossessed = (affixes: readonly string[]) => affixes.includes('possessed');

/** What the tier's elite packs come at, times levels.txt's MonU (More Elite Packs). */
export const packShare = (affixes: readonly string[]) => (affixes.includes('packs') ? MORE_PACKS : 1);

/** What Replenish Life and the potions heal on the tier (Healing -40%). */
export const healShare = (affixes: readonly string[]) => (affixes.includes('healing') ? LESS_HEALING : 1);

/** Whether the belt is shut on the tier: potions are drunk as they're walked onto, and the belt's stay put. */
export const beltShut = (affixes: readonly string[]) => affixes.includes('nobelt');

// ——— What they pay (HOR-549, the spec's §2.3) ———

/**
 * D2's NoDrop at /players 1, 3, 5 and 7 (D2MOO's TreasureClass NoDrop, here Hell's monsters' 62.5%): a tier with 1, 2
 * or 3 affixes drops as /players 3, 5 or 7, and past 3 stays at 7's (D2's table stops at 8).
 */
export const NO_DROP = [0.625, 0.39, 0.24, 0.15] as const;
/**
 * What a tier pays by its number (HOR-5245, the owner, 31 Oct: "TZ 12 is too low to give all"): +3% Magic Find and
 * gold a tier to RAMP_TIER; past it, with no cap, +1% Magic Find a tier (HOR-5627, the owner, 1 Nov: "tune down the MF")
 * and +1% gold (HOR-5676, the owner, 1 Nov: "fix gold overflown"; it was +2%); +1% experience and +2% items a tier. Magic Find is D2's, diminishing on uniques, sets and rares
 * (items.ts rollQuality), so the items carry the deep tiers' pay too: kills slow as tiers deepen, and items a kill fell
 * with them (HOR-4071).
 */
export const PAY_PER_TIER = { magicFind: 3, gold: 3, experience: 1, items: 2 } as const;
/** Past this tier Magic Find and gold climb PAY_PAST_RAMP a tier. */
export const RAMP_TIER = 40;
export const PAY_PAST_RAMP = { magicFind: 1, gold: 1 } as const;

/** Tier `tier`'s Magic Find or gold, in percent: PAY_PER_TIER's to RAMP_TIER, PAY_PAST_RAMP's after. */
const ramped = (tier: number, kind: 'magicFind' | 'gold') =>
  PAY_PER_TIER[kind] * Math.min(tier, RAMP_TIER) + PAY_PAST_RAMP[kind] * Math.max(0, tier - RAMP_TIER);

/** What tier `tier` with `affixes` pays: its monsters' gold drops, Magic Find, experience, gold and items. */
export function tierPay(tier: number, affixes: readonly string[]) {
  const n = countAffixes(affixes);
  return {
    /** What a monster's gold drops come at, over a tier with none: (1 - NoDrop) over Hell's own, by its affixes. */
    drops: (1 - NO_DROP[Math.min(n, NO_DROP.length - 1)]) / (1 - NO_DROP[0]),
    /** Added to the hero's Magic Find, as gear's is. */
    magicFind: ramped(tier, 'magicFind'),
    /** What a kill's experience is times. */
    experience: 1 + (PAY_PER_TIER.experience * tier) / 100,
    /** Added to her gold gain (1 + Gold Find), as gear's is. */
    gold: ramped(tier, 'gold') / 100,
    /** What the tier's item chances are times, over TERROR_ELITE_SHARE's (combat.ts terrorShare). */
    items: 1 + (PAY_PER_TIER.items * tier) / 100,
  };
}

/** A run that's no tier pays nothing more. */
export const NO_PAY = tierPay(0, []);

/** What the run pays more: its tier's, or nothing. */
export const runPay = (world: Pick<World, 'terror'>) => (world.terror ? tierPay(world.terror.tier, world.terror.affixes) : NO_PAY);

// The Siege's drops (HOR-8155, the endgame economy decided 17 Nov: docs/balance/2026-11-17-endgame-economy.md, "The
// Siege's drops"), kept here apart from siege/siege.ts's imports for combat.ts: the loot model's own knob, the elites'
// share of Hell's chances (combat.ts terrorShare, TERROR_ELITE_SHARE's 0.4 in a tier), never an ad hoc multiplier.

/** The Siege's elites' share of Hell's item chances: an hour pays 0.96-1.48 times a hero's best Terror hour before HOR-8179. */
export const SIEGE_ELITE_SHARE = 0.5;
/** The Infernal Siege's share over The Siege's (0.625 of Hell's), as D2's Hell pays over Nightmare. */
export const INFERNAL_SHARE = 1.25;
/**
 * The Infernal Siege's key holders' chance over a tier's (pandemonium.ts keyChance): the design's "key chances" bonus.
 * Measured and kept (18 Nov, docs/balance/2026-11-18-endgame-measured.md). It applies after the chance's cap at 1
 * (HOR-8246), so it counts at every depth: past a sure drop, a second drop half the time (pandemonium.ts keyDrops).
 */
export const INFERNAL_KEYS = 1.5;

// ——— What the player reads ———

/** The affixes' names, in the pool's order, for the title card's lines, the HUD's line and the panel's. */
export function affixNames(affixes: readonly string[]): string[] {
  return sorted(affixes).map((id) => affixOf(id)!.name);
}

/** One line of them, as the HUD and the TERROR panel show them: "Extra Strong · Fire Enchanted". */
export const affixLine = (affixes: readonly string[]) => affixNames(affixes).join(' · ');

/**
 * What tier `tier` pays (tierPay), as the TERROR panel says it under the tier (HOR-550) and a replay's hover box
 * (HOR-1333): "Pays +36% MF · +12% XP · +36% gold", in D2 players' own shorthand so it fits the panel's line. It goes by
 * the tier alone (HOR-5245), so the three offers pay the same; their affixes' NoDrop pays gold piles. Its items share
 * ("+24% items") while a tier's monsters drop (pit.ts PIT off, HOR-8852); with the Pit's switch on none (HOR-8682: a
 * Pit tier's monsters drop none and its act boss's items go by bossPicks, so `items` counted in the Cow tier and The
 * Siege alone).
 */
export function payLine(tier: number) {
  const pay = tierPay(tier, []);
  const percent = (times: number) => Math.round((times - 1) * 100);
  const line = `Pays +${pay.magicFind}% MF · +${percent(pay.experience)}% XP · +${Math.round(pay.gold * 100)}% gold`;
  return PIT.on ? line : `${line} · +${percent(pay.items)}% items`;
}
