// The Siege's pace (HOR-8155, docs/design/2026-11-17-pit-and-endless.md "Decided"): the run's tier climbs with its clock
// on a curve, and a fast act moves the clock on. One table to tune (SIEGE_PACE): the curve is the endgame economy's
// measured fit (decided 17 Nov, docs/balance/2026-11-17-endgame-economy.md, "The Siege's pace curve"), on the live
// heroes HOR-8136 part 3 played, its anchors moved to the Terror curve's tiers of equal monster life (HOR-8337,
// docs/balance/2026-11-27-siege-against-the-boards.md); the jumps are measured on the same heroes in The Siege itself
// (18 Nov, docs/balance/2026-11-18-endgame-measured.md). Pure, for the tests and the server.
//
// - The clock is the run's played time (world time, which stands under the menus, the cards and the loading screens),
//   plus what fast acts moved it on (`jumps`), plus where the run started on the curve (`from`: 0 for The Siege, the
//   clock at its tier, Terror 300, for The Infernal Siege).
// - The clock walks the curve at SIEGE_PACE.speed (1.25 since 28 Nov, HOR-8726): each anchor at four fifths of its minute.
// - The tier at a clock is the curve's, between its anchors straight in log tier (each stretch multiplies the tier by a
//   fixed factor a minute), past its last at its last stretch's factor.
// - An act cleared under a jump's time moves the clock on by its minutes: the fastest first.
import { MAX_TIER } from '../terror.ts';
import { SimMath } from '../simMath.ts';

/** The table to tune (HOR-8155): every number of The Siege's pace in one place. */
export const SIEGE_PACE = {
  /**
   * The curve: [minute, tier] anchors, the first at the run's start (Terror 1 at 0:00). The endgame economy's fit (mid
   * heroes meet their wall 11-15 minutes in, strong ones 17-33) was Terror 20 at 4 minutes, 60 at 8, 150 at 12, 300 at 16,
   * 500 at 20, 800 at 24, 1,300 at 28 and 2,000 at 32 on D2's tables. The Terror curve (HOR-8337, rules.ts tierLifeScale:
   * D2's tables to T266, then 0.68% more monster life a tier) makes the deeper ones harder, so each anchor stands at the
   * tier of the same monster life: 298, 438, 570, 709 and 834. At every minute the monsters have the fit's life. Measured
   * on the live boards' deepest heroes (27 Nov, docs/balance/2026-11-27-siege-against-the-boards.md): runs of 18-44
   * minutes, 31.6 in the middle, ending at T424-T1,338 a couple of minutes after the hero falls behind. Today's anchors on
   * the curve ran 7 minutes shorter but let the board's depth outrun the hero's power (T2,282 beside a Pit walled at
   * T1,000-T1,300). Between two anchors the tier climbs straight in log tier; past the last, at the last stretch's factor
   * a minute (×1.04).
   */
  curve: [
    [0, 1],
    [4, 20],
    [8, 60],
    [12, 150],
    [16, 298],
    [20, 438],
    [24, 570],
    [28, 709],
    [32, 834],
  ] as readonly (readonly [number, number])[],
  /**
   * How fast the run's clock walks the curve: 1.25, so each anchor comes at four fifths of its minute (Terror 150 at
   * 9:36, 298 at 12:48, 834 at 25:36). The owner, 28 Nov, from the beta: "TZ progression in the siege is slow" (a
   * level-99 Assassin spent its first 8 minutes in Terror 1-60 and reached T247 at 15 minutes), then: 1.5 "too fast",
   * 1.0 "too slow", "a meaningful challenge"; 1.25 to try. The same tiers and walls, met in four fifths of the time (the
   * live boards' deepest heroes' 31.6 minutes in the middle, 27 Nov, about 25); the fast acts' jumps stay in the clock's
   * minutes, so each is worth 1.25 times the tiers.
   */
  speed: 1.25,
  /**
   * A fast act's jump: an act cleared (its boss's fall) under `under` seconds of its own moves the clock on by
   * `minutes`, the fastest that applies: under 1:55 two minutes, under 2:05 one.
   *
   * Measured (docs/balance/2026-11-18-endgame-measured.md): an act of The Siege can't be cleared much under 1:51 (its
   * nine waves come a twelfth a second, 108 s, then the boss), so the design's example (under 1:30 four minutes, under
   * 2:30 two) never paid its four and paid its two on every act below about Terror 150, every hero's, the mid kit's too:
   * the clock ran at twice the curve's pace early, and the live heroes met their walls 4-10 minutes before the fit puts
   * them (mid 9-12 minutes, strong 10-23). At the floor (+2) and within 10 s of it (+1) a jump rewards an act cleared as
   * fast as it comes, 0-4 minutes a run, and the walls land where the fit has them: mid 10-15 minutes, strong 17-28.
   */
  jumps: [
    { under: 115, minutes: 2 },
    { under: 125, minutes: 1 },
  ] as readonly { under: number; minutes: number }[],
  /**
   * The tier The Infernal Siege starts at, on the same curve from where it stands there (the owner, 17 Nov: Terror 100
   * then). Terror 300 on the Terror curve (27 Nov, docs/balance/2026-11-27-siege-against-the-boards.md): from T300 the live
   * boards' deepest heroes ran as long as from T100 (13-14 minutes in the middle) and reached deeper (T754 against T628),
   * the 6 minutes it skips being D2's own tables' tiers; from T500, with no boons yet, 9 of 14 fell within 9 minutes.
   */
  infernalTier: 300,
} as const;

type Anchor = readonly [number, number];

/** The curve the run walks: SIEGE_PACE.curve's anchors at its speed, [minute, tier]. */
export const PACED_CURVE: readonly Anchor[] = SIEGE_PACE.curve.map(([minute, tier]) => [minute / SIEGE_PACE.speed, tier] as const);

/** The curve's anchors in seconds: [seconds, tier]. */
const anchors = (curve: readonly Anchor[] = PACED_CURVE): Anchor[] => curve.map(([minute, tier]) => [minute * 60, tier] as const);

/**
 * The tier the curve stands at at `clock` seconds, unrounded: straight in log tier between anchors (t0 × (t1 / t0) to
 * the stretch's share), the last stretch's factor past them.
 */
export function curveAt(clock: number, curve: readonly Anchor[] = PACED_CURVE): number {
  const points = anchors(curve);
  const c = Math.max(0, clock);
  for (let i = 1; i < points.length; i++) {
    const [s1, t1] = points[i];
    const [s0, t0] = points[i - 1];
    if (c <= s1 || i === points.length - 1) return t0 * SimMath.pow(t1 / t0, (c - s0) / (s1 - s0));
  }
  return points[0][1];
}

/** The run's tier at `clock` seconds: the curve's, whole, 1 to MAX_TIER. */
export const tierAt = (clock: number, curve: readonly Anchor[] = PACED_CURVE) => Math.max(1, Math.min(MAX_TIER, Math.floor(curveAt(clock, curve) + 1e-6)));

/**
 * The first clock (seconds) at which the curve reaches `tier`: 0 for the first anchor's or below. The inverse of
 * tierAt, so tierAt(clockAt(n)) is n.
 */
export function clockAt(tier: number, curve: readonly Anchor[] = PACED_CURVE): number {
  const points = anchors(curve);
  if (tier <= points[0][1]) return 0;
  for (let i = 1; i < points.length; i++) {
    const [s1, t1] = points[i];
    const [s0, t0] = points[i - 1];
    if (tier <= t1 || i === points.length - 1) return s0 + ((s1 - s0) * SimMath.log(tier / t0)) / SimMath.log(t1 / t0);
  }
  return points[points.length - 1][0];
}

/** Seconds from `clock` till the tier climbs one: what the HUD's "88 in 0:42" counts down. Never below 0. */
export function nextTierIn(clock: number, curve: readonly Anchor[] = PACED_CURVE): number {
  const tier = tierAt(clock, curve);
  if (tier >= MAX_TIER) return Infinity;
  return Math.max(0, clockAt(tier + 1, curve) - clock);
}

/** What an act cleared in `seconds` of its own moves the clock on (seconds): the fastest jump it's under, else none. */
export function actJump(seconds: number, jumps: readonly { under: number; minutes: number }[] = SIEGE_PACE.jumps): number {
  const fastest = [...jumps].sort((a, b) => a.under - b.under).find((j) => seconds < j.under);
  return fastest ? fastest.minutes * 60 : 0;
}

/** Where a run starts on the curve (seconds): The Siege at 0:00, The Infernal Siege where the curve stands at its tier. */
export const startClock = (infernal: boolean) => (infernal ? clockAt(SIEGE_PACE.infernalTier) : 0);
