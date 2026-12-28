// Run speed by D2's rule (HOR-458, HOR-588): every source of Faster Run/Walk, gear and the Faster Run/Walk card alike,
// adds to one total, as D2 has one stat for it (STAT_ITEM_FASTERMOVEVELOCITY), and that total goes through D2's
// diminishing returns. The skills' speed (Increased Speed, Burst of Speed, Vigor, Frenzy, Feral Rage) is D2's
// STAT_VELOCITYPERCENT, which adds to that pool as it is: one sum of percents, not a product.
import type { Player } from './types.ts';

/**
 * The run speed `frw` Faster Run/Walk gives, in percent: 150 × FRW / (150 + FRW) (D2MOO D2Common `Units.cpp`
 * UNITS_GetAnimStatBasePercentage, whose base percentage for STAT_ITEM_FASTERMOVEVELOCITY is 150, added to
 * STAT_VELOCITYPERCENT in UNITS_UpdateAnimRateAndVelocity). 20% is 17, 40% is 31, 100% is 60, 200% is 85, and never
 * 150. Whole points, cut toward zero as D2's integer division is.
 */
export const FRW_BASE = 150;
export function effectiveFrw(frw: number): number {
  return frw > -FRW_BASE ? Math.trunc((frw * FRW_BASE) / (frw + FRW_BASE)) : frw;
}

/**
 * Her run speed's percent of her base: 100 + the skills' velocity + what her Faster Run/Walk gives (D2MOO
 * UNITS_UpdateAnimRateAndVelocity: STAT_VELOCITYPERCENT plus the item stat's effective percent, one sum).
 */
export const speedPercent = (p: Pick<Player, 'frw' | 'velocity'>) => 100 + (p.velocity ?? 0) + effectiveFrw(p.frw ?? 0);

/** Moves her speed by what the pool gives now over what it gave before `change` touched it. */
function repool(p: Player, change: () => void) {
  const was = speedPercent(p);
  change();
  p.speed *= speedPercent(p) / was;
}

/** Adds `delta` Faster Run/Walk to her total (Player.frw). */
export function addFrw(p: Player, delta: number) {
  repool(p, () => (p.frw = (p.frw ?? 0) + delta));
}

/** Adds `delta` points of a skill's velocity (skills.txt velocitypercent) to her pool (Player.velocity), beside FRW's. */
export function addVelocity(p: Player, delta: number) {
  if (delta) repool(p, () => (p.velocity = (p.velocity ?? 0) + delta));
}
