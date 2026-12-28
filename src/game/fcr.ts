// Cast speed by D2's rule (HOR-746, HOR-732's audit item 2): every source of Faster Cast Rate (gear, its Increased
// Attack Speed at half, the mana-per-level lines, the Faster Cast Rate card, Meditation's mana recovery) adds to one
// total, as D2 has one stat for it (STAT_ITEM_FASTERCASTRATE), and that total goes through D2's diminishing returns to
// a capped rate. Each source used to multiply the recharge on its own, uncapped: 200% from gear recharged skills in a
// third of their time, where D2's best is 0.57 of it. The classes' own hastes (Warmth, Fanaticism, Burst of Speed, the
// Druid's sun) stay their own multipliers, outside the pool (Player.castSpeed is theirs times Player.fcrSpeed), as
// HOR-570 decided.
// HOR-1272 reverses HOR-746's D2 cap at the user's request ("i think we could do FCR up to 100% cap"): the cap is 200,
// twice as often, where D2's is 175, and the curve is steeper to reach it at D2's own 200% Faster Cast Rate, as D2's
// curve only nears 220 as the total grows without end (a cap of 200 on it would take 600%). The diminishing returns stay.
// HOR-4166 makes that cap soft (HOR-3412's study, option C, docs/balance/2026-10-26-fcr-cap.md): past 200 every haste
// counts at half, up to 250, so nothing past it is wasted outright. Up to 200 nothing changed. The owner kept it for the
// casters (28 Oct: "no buffs for the Paladin or the Barbarian; this change is for casters"): the Paladin, the Barbarian
// and the Amazon keep the hard cap at 200 (SOFT_CAP).
import { warlockInstalled } from './classes/warlockInstalled.ts';
import type { ClassName } from './classes/kit.ts';
import type { Player } from './types.ts';

/**
 * The cast rate past which every haste counts at half: 200, a skill cast twice as often as its base (HOR-1272). Not
 * D2's: D2's is 175, 1.75 times as often (D2MOO Units.cpp), which HOR-746 had. A hard cap until HOR-4166.
 */
export const FCR_RATE_CAP = 200;
/** The cast rate no haste passes (HOR-4166): 250, a recharge in 40% of its time, reached at a rate of 300 before the half. */
export const FCR_RATE_CEILING = 250;
/** What a haste's rate counts for past FCR_RATE_CAP (HOR-4166). */
export const PAST_CAP = 0.5;
/**
 * The classes whose cap is soft (HOR-4166): the casters. The others' is hard, as it was for all until then: past it no
 * haste adds, and their ceiling is their cap (the owner, 28 Oct). The Warlock's in his playtest, a caster (HOR-4429).
 */
export const SOFT_CAP: ReadonlySet<ClassName> = new Set(['sorceress', 'necromancer', 'druid', 'assassin', ...(warlockInstalled ? (['warlock'] as const) : [])]);
/** D2's 120 for the stat (UNITS_GetAnimStatBasePercentage): the total at which the curve has given half its reach. */
const FCR_BASE = 120;
/** What the curve reaches as the total grows without end: D2's 120, raised to 160 so 200% gives the cap (HOR-1272). */
const FCR_REACH = 160;

/**
 * A recharge's multiplier for `fcr` Faster Cast Rate, before the cap: 100 over the rate, 100 + 160 × FCR / (120 + FCR)
 * (HOR-1272). D2's is 100 + 120 × FCR / (120 + FCR) at most 175 (D2MOO D2Common Units.cpp
 * UNITS_UpdateCastAnimRateAndVelocity), which HOR-746 had. 10% is 0.89, 100% is 0.58, 200% is 0.5, and never below
 * 1 / 2.6. Past 200% the rate goes on, and castShare halves it (HOR-4166; it stopped at 200 until then). Breakpoints
 * have no frames to fall on here (a skill recharges on a cooldown), so the curve is smooth.
 */
export function fcrSpeed(fcr: number): number {
  const effective = fcr > -FCR_BASE ? (fcr * FCR_REACH) / (fcr + FCR_BASE) : fcr;
  return 100 / Math.max(1, 100 + effective);
}

/** Faster Cast Rate points for a recharge multiplier `speed` an older source gave (0.8 is 25%), to add to the pool. */
export const fcrPoints = (speed: number) => (speed > 0 ? (1 / speed - 1) * 100 : 0);

/** Adds `delta` Faster Cast Rate to her total (Player.fcr), moving her cast speed by what the pool gives now over before. */
export function addFcr(p: Player, delta: number) {
  if (!delta) return;
  const was = fcrSpeed(p.fcr ?? 0);
  p.fcr = (p.fcr ?? 0) + delta;
  const now = fcrSpeed(p.fcr);
  p.castSpeed *= now / was;
  p.fcrSpeed = now;
}

/**
 * The cast rate `rate` counts for under the cap `cap` (castRateCap): in full up to it, then at half (PAST_CAP), up to
 * the ceiling, 1.25 times the cap (HOR-4166). With `soft` false (a class outside SOFT_CAP), nothing past the cap.
 */
export function softRate(rate: number, cap: number, soft = true): number {
  if (rate <= cap) return rate;
  if (!soft) return cap;
  return Math.min(cap + (rate - cap) * PAST_CAP, (cap * FCR_RATE_CEILING) / FCR_RATE_CAP);
}

/**
 * The share of its time a recharge or a swing takes (HOR-746): her cast speed, every haste in it (the pool's and the
 * classes' own, Warmth, Fanaticism, Burst of Speed, the Druid's sun), through the cap. D2 sums a skill's own speed into
 * the same rate as items' (SIAS beside EIAS) under one cap, so every haste shares it: past twice as often as her base
 * (FCR_RATE_CAP, HOR-1272: D2's 175 raised to 200 with the pool's) a caster's rate counts at half, and no stack casts
 * more than 2.5 times as often (FCR_RATE_CEILING, HOR-4166); the other classes' stops there (SOFT_CAP). Read this, not
 * Player.castSpeed, wherever a time is scaled.
 */
export const castShare = (p: Pick<Player, 'castSpeed' | 'castBase' | 'cls'>) =>
  striking && striking.player === p ? striking.share : 100 / softRate(100 / p.castSpeed, castRateCap(p), SOFT_CAP.has(p.cls));

/**
 * The hero striking with a weapon skill under D2's recipe (HOR-6337 step C) and the share of its time each swing and its
 * recharge take (weaponRecipe.ts attackShare), which castShare gives in its own place while she does: D2's attack rate,
 * never Faster Cast Rate. Null otherwise.
 */
let striking: { player: object; share: number } | null = null;
/** Sets (or with null, clears) the hero striking with a weapon skill and her share (castShare). */
export function strikeWith(player: object | null, share = 1) {
  striking = player ? { player, share } : null;
}

/**
 * A skill's swings' share for her under D2's recipe, null for one outside it: weaponRecipe.ts hands it in as it loads
 * (attackShare), so the casting loop and the character screen reach it without an import cycle.
 */
let weaponShareOf: (p: Player, def: { growth?: unknown }) => number | null = () => null;
export function useWeaponShare(share: typeof weaponShareOf) {
  weaponShareOf = share;
}
/** Skill `def`'s swings' share for `p` under D2's recipe (weaponRecipe.ts attackShare), null for one outside it. */
export const weaponShare = (p: Player, def: { growth?: unknown }) => weaponShareOf(p, def);
/** Strikes with skill `def` (strikeWith): her attack rate for a weapon skill under D2's recipe, castShare's own else. */
export function strikeFor(p: Player, def: { growth?: unknown }) {
  const share = weaponShareOf(p, def);
  strikeWith(share === null ? null : p, share ?? 1);
}

/**
 * The cast rate past which every haste counts at half, for her: FCR_RATE_CAP, raised by Charsi's Faster Cast Rate ranks
 * (HOR-1269, the user, 22 Oct: "increase the cap beyond the current 50%"). Her five ranks' 20% make it 240, and her
 * ceiling 300 (castRateCeiling), a recharge in a third of its time at best.
 */
export const castRateCap = (p: Pick<Player, 'castBase'>) => FCR_RATE_CAP * (1 + (p.castBase ?? 0) / 100);

/**
 * The cast rate no haste passes, for her (HOR-4166): FCR_RATE_CEILING, raised by Charsi's ranks as the cap is; her cap
 * itself for a class outside SOFT_CAP.
 */
export const castRateCeiling = (p: Pick<Player, 'castBase' | 'cls'>) =>
  (SOFT_CAP.has(p.cls) ? FCR_RATE_CEILING : FCR_RATE_CAP) * (1 + (p.castBase ?? 0) / 100);

/**
 * How much shorter her recharges get, as she is now, with `delta` more Faster Cast Rate in her pool (HOR-3412): a
 * card's or Meditation's line says what it adds for her, half as much past her cap, nothing at her ceiling.
 */
export function fcrGain(p: Pick<Player, 'fcr' | 'castSpeed' | 'castBase' | 'cls'>, delta: number): number {
  const fcr = p.fcr ?? 0;
  const castSpeed = (p.castSpeed * fcrSpeed(fcr + delta)) / fcrSpeed(fcr);
  return 1 - castShare({ castSpeed, castBase: p.castBase, cls: p.cls }) / castShare(p);
}

/**
 * A card's line for Faster Cast Rate it adds (`what`, its words) that makes her recharges `gain` shorter (fcrGain): the
 * share it adds for her now, or that it adds nothing at her cap (HOR-3412). The card's level alone said "37% faster" to
 * a Sorceress whose Warmth already had her at the cap. Past the cap a card can add under half a percent, which isn't
 * nothing (HOR-4166).
 */
export function fcrCard(what: string, gain: number): string {
  const percent = Math.round(gain * 100);
  if (percent > 0) return `${what}: skills recharge ${percent}% faster for you now`;
  return gain > 1e-9 ? `${what}: skills recharge less than 1% faster for you now` : `${what}: nothing for you now, at your cast rate cap`;
}

/**
 * The Faster Cast Rate at which her rate before the cap reaches `rate`, with the hastes she has besides the pool (the
 * classes', Charsi's): 0 when they reach it alone, Infinity when the pool's curve can't (its rate nears 260). The pool's
 * rate turned back: 100 + 160 × F / (120 + F) is r at F = 120 × (r − 100) / (160 − (r − 100)).
 */
function fcrForRate(p: Pick<Player, 'fcr' | 'castSpeed'>, rate: number): number {
  const others = fcrSpeed(p.fcr ?? 0) / p.castSpeed;
  const pool = rate / others - 100;
  if (pool <= 0) return 0;
  if (pool >= FCR_REACH) return Infinity;
  return (FCR_BASE * pool) / (FCR_REACH - pool);
}

/**
 * The Faster Cast Rate at which her recharges reach her cap, where more counts at half (HOR-3412, HOR-4166, the
 * character screen): 200 with no haste besides the pool; 0 when her other hastes reach the cap alone.
 */
export const fcrAtCap = (p: Pick<Player, 'fcr' | 'castSpeed' | 'castBase' | 'cls'>) => fcrForRate(p, castRateCap(p));

/**
 * The Faster Cast Rate at which her recharges reach her ceiling, past which more adds nothing (HOR-4166): her rate
 * before the cap at the cap plus twice the room above it, 300 (360 with Charsi's five ranks). Infinity with no haste
 * besides the pool, whose rate never gets there; 0 when her other hastes reach it alone. fcrAtCap for a class outside
 * SOFT_CAP, whose ceiling is her cap.
 */
export const fcrAtCeiling = (p: Pick<Player, 'fcr' | 'castSpeed' | 'castBase' | 'cls'>) =>
  fcrForRate(p, castRateCap(p) + (castRateCeiling(p) - castRateCap(p)) / PAST_CAP);

/**
 * Adds `delta` percent to her base cast rate (Player.castBase): Charsi's Faster Cast Rate (HOR-1269). Outside the pool
 * and its diminishing returns, as a class's own haste is, and it lifts the cap and the ceiling by as much, so it adds in
 * full however fast she already casts. Free under ?mana, as the classes' hastes are (overdrive.ts pays for
 * Player.fcrSpeed alone).
 */
export function addCastBase(p: Player, delta: number) {
  if (!delta) return;
  const was = 1 + (p.castBase ?? 0) / 100;
  p.castBase = (p.castBase ?? 0) + delta;
  p.castSpeed *= was / (1 + p.castBase / 100);
}
