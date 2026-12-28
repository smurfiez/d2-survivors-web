// A Terror tier's waves (HOR-3067, the user's design of 25 Oct): a tier run's field comes as a set count of monsters
// in nine waves, then its boss as the tenth, where an act of Hell is six minutes of a field kept topped up. Every clear
// took six minutes and a few seconds then (98% of 3,241 on the leaderboard), so its time said nothing of the build.
//
// - A tier holds tierMonsters(tier) monsters, WAVES waves of a ninth of them each.
// - A wave comes in progressively, never all at once: a batch every second of about a WAVE_SECONDS-th of it
//   (waveBatch), as the Director's batches come, waiting while waveField stand: 80 for the first wave, climbing to
//   WAVE_FIELD's 150 by the ninth (the user, 25 Oct). A hero slower than the waves meets a tier's field as it stood
//   before them, opening at 80 and climbing, and takes longer, rather than up to 390 at once. Past tier 100 the field
//   grows as the wave does, so it stands the same share of its wave as at tier 100; and a hero who kills faster than
//   twice a normal player's pace, over the last minute or so, meets a deeper field again, up to FIELD_MOST times it
//   in all (grownField, HOR-8337).
// - The next wave doesn't wait for the last to be cleared: one of the first eight is followed once it has all come in
//   and no more than WAVE_NEXT of a wave stands, leftovers of earlier waves counted in, so waves overlap and the screen
//   never drains between them (HOR-3408, the user's of 26 Oct: a top Paladin "one shotting everything" sat on an empty
//   screen), and never sooner than WAVE_SECONDS - 1 after it began (nextWave): D2's packs bring their parties past a
//   batch's budget, and a wave of them came in in 9 s, so a tier's fastest clear would have been a matter of its packs.
//   Up to the ninth, never later than WAVE_MOST after it began, whatever stands (the user, 25 Oct), what hadn't come of
//   it coming with the next (`carry`): the areas and events move on for a build that kills slower than the waves come.
// - The boss, the tenth, comes only once every monster of the tier has come and no more than WAVE_LEFT of a wave
//   stands besides the elites (trashWeight), however long it takes (the user, 25 Oct: a hero who survives without
//   killing doesn't climb). His doom keeps any build from being stuck on him once he's come.
// - Nor does the ninth wait on what can't come or can't be reached (HOR-3673): what the field refuses it though it has
//   room for it is counted out WAVE_MOST in (refusedOut), and stage.ts brings what the boss waits on into her sight once
//   it has been out of it a while (Director.bringIn, holdingBoss). What she has no room for is never counted out.
// - What stands is weighed by rank (standingWeight, HOR-3409): a champion counts 3, a unique or super unique 5, as D2
//   shares out its experience, so a build that leaves the elites standing holds each of the first eight waves up to
//   WAVE_MOST. The treasure thief counts nothing: he runs, he doesn't fight. Nor the Diablo Clone (HOR-406): a hero who
//   can't beat him climbs past him, and he comes again. The boss waits besides till no champion or
//   unique she can hurt stands (elitesStanding, combat.ts canHurt, the owner's of 26 Oct: "i want to avoid zero dps
//   builds"), however long it takes: a tier has TIER_TIME_LIMIT (tierClock.ts). One immune to every element her side
//   deals, after what breaks immunities, holds nothing: champions immune to a fire Sorceress's one element, left
//   standing by every wave since the first, held him for good while they were weighed in the ninth's line (the release
//   review of 26 Oct).
// - The act's clock follows the waves (waveClock): each wave is a ninth of the act's six minutes, run through as its
//   monsters fall. Its areas, events, the Throne's waves of Baal's minions, the Cow tier's steps and the boss's coming
//   all go by that clock, so they come with the waves as they came with the minutes.
import { SimMath } from './simMath.ts';
import { ACT_LENGTH } from './acts/index.ts';
import { NORMAL_PACE } from './elitePacks.ts';
import type { Enemy, EnemyRank } from './types.ts';

export const WAVES = 9;
/**
 * The share of a wave that may still stand, weighed (standingWeight), as the next of the first eight begins (HOR-3408):
 * waves overlap. At 15% the screen drained to about 40 before each wave came in a twelfth a second.
 */
export const WAVE_NEXT = 0.4;
/** The share of a wave that may still stand, weighed, as the boss comes after the ninth: a tier all but cleared. */
export const WAVE_LEFT = 0.15;

/**
 * What a monster standing weighs toward a wave (HOR-3409): its rank's share of D2's experience. D2 1.14d's unique mods
 * give every champion and unique a level bonus that makes its experience five times its monster's, and a champion's
 * own mod then takes two fifths of it off: three times. Everything else, a unique's minions too, counts one (the user,
 * 26 Oct), so what weighs is the elites a build leaves standing.
 */
export const RANK_WEIGHT: Partial<Record<EnemyRank, number>> = { champion: 3, boss: 5 };

/**
 * What the waves count of a monster: none for the dead, the breakables, the treasure thief, who runs from the fight, and
 * the Diablo Clone (HOR-406), whom a hero who can't beat him climbs past.
 */
type Standing = Pick<Enemy, 'dead' | 'rank' | 'thief' | 'clone'>;
const counts = (e: Standing) => !e.dead && e.rank !== 'breakable' && !e.thief && !e.clone;

/** Whether a monster is an elite the boss waits for (HOR-3409): a champion, a unique or a super unique. */
const isElite = (e: Pick<Enemy, 'rank'>) => e.rank === 'champion' || e.rank === 'boss';

/**
 * How many champions and uniques stand among `enemies` that her side can hurt (`hurts`: combat.ts canHurt, HOR-3409):
 * what the boss waits for.
 */
export function elitesStanding<T extends Standing>(enemies: readonly T[], hurts: (e: T) => boolean) {
  let n = 0;
  for (const e of enemies) if (counts(e) && isElite(e) && hurts(e)) n++;
  return n;
}

/**
 * How many of `enemies` stand, heads not weights: the HUD's "left" (HOR-3529). Counted of the waves' own monsters, it
 * only goes down: one that comes in is one fewer to come, and the weights' jumps for an elite stay out of it.
 */
export function standingCount(enemies: readonly Standing[]) {
  let n = 0;
  for (const e of enemies) if (counts(e)) n++;
  return n;
}

/** What `enemies` weigh standing (RANK_WEIGHT). */
export function standingWeight(enemies: readonly Standing[]) {
  let weight = 0;
  for (const e of enemies) if (counts(e)) weight += RANK_WEIGHT[e.rank] ?? 1;
  return weight;
}

/** What `enemies` weigh standing besides the champions and uniques: what the ninth's WAVE_LEFT is held to. */
export function trashWeight(enemies: readonly Standing[]) {
  let weight = 0;
  for (const e of enemies) if (counts(e) && !isElite(e)) weight += RANK_WEIGHT[e.rank] ?? 1;
  return weight;
}
/**
 * The most standing for the ninth wave's batches to come: about a tier's busiest field before the waves (Act V's peak
 * floor of 125 and its batches). Uncapped, waves came at 390 on slower heroes, and the harness's Terror arms cleared
 * 18 of 42 runs where batch/next cleared 31 (HOR-3067).
 */
export const WAVE_FIELD = 150;
/**
 * The first wave's: a tier's field opened at Act V's 80 before the waves (field.ts FLOORS). At 150 from the first
 * wave the harness's Sorceress died in all her Terror 1 and 4 runs within four minutes, where batch/next's cleared.
 */
export const WAVE_FIELD_FROM = 80;

/** The most standing for wave `wave`'s (0-8) batches to come: WAVE_FIELD_FROM, climbing evenly to WAVE_FIELD by the ninth. */
export const waveField = (wave: number) => Math.round(WAVE_FIELD_FROM + ((WAVE_FIELD - WAVE_FIELD_FROM) * Math.min(wave, WAVES - 1)) / (WAVES - 1));

/**
 * The kills a minute (the Director's killPace) up to which a tier's field stands at waveField (HOR-8337): twice a
 * normal player's pace on a tier (elitePacks.ts NORMAL_PACE). A hero who can't keep up never meets a deeper field.
 */
export const FIELD_PACE_FROM = 2 * NORMAL_PACE.terror;
/**
 * The kills a minute at which it stands at FIELD_GROWS times waveField: about what the strongest heroes topped out at on
 * today's field of 80-150 (1,900-2,600, docs/balance/2026-11-17-terror-pace.md).
 */
export const FIELD_PACE_TOP = 6 * NORMAL_PACE.terror;
/**
 * The most times waveField a fast killer's field holds (HOR-8337). At 80-150 standing, entering at the field's edge and
 * walking in, a hero who kills all that comes in range waits on the next to arrive, so gear stopped buying time; twice
 * the field cleared every strong hero about twice as fast with fewer deaths (option C, the 17 Nov study). The cap is
 * there because a deeper field killed weaker heroes (HOR-3067), so it grows only with the hero's pace, as the elite packs come
 * by it (elitePacks.ts pacePay), on the same pace: the hero's kills a minute smoothed over a minute of world time (stage.ts
 * PACE_WINDOW). Smoothed over 20 s, bursts opened it for heroes killing 500-700 a minute, who lost tiers at their 10:00
 * that they clear today (docs/balance/2026-11-20-terror-density.md). D2 itself has no cap: an area's monsters are all
 * there for whoever clears them.
 */
export const FIELD_GROWS = 2;

/** How many times waveField stand for a hero killing `pace` a minute: 1 up to FIELD_PACE_FROM, climbing evenly to FIELD_GROWS at FIELD_PACE_TOP. */
export const paceGrowth = (pace: number) => 1 + (FIELD_GROWS - 1) * Math.min(1, Math.max(0, (pace - FIELD_PACE_FROM) / (FIELD_PACE_TOP - FIELD_PACE_FROM)));

/** The tier whose field stands at FIELD_MOST times waveField on the tier alone (HOR-8337): where the deep heroes wall on the tier curve. */
export const FIELD_FULL_TIER = 1000;
/**
 * How many times waveField stand in a tier whose waves are `size` each (HOR-8337): 1 up to tier 100 (DEEP_FROM), then
 * climbing evenly with the wave's size to FIELD_MOST at FIELD_FULL_TIER's (tierMonsters): 1.32 at tier 200, 1.58 at
 * 300, 2.02 at 500, 2.43 at 700. Past tier 100 a tier's count climbs fast (HOR-8136) while its field stood at 80-150, so at tier 835
 * a wave of 1,013 came 83 at a time, too few for so deep a tier (a player's report), and
 * the owner, 21 Nov, on raising the cap with the tier: "yes thats what i want! i have the hero to feel overwelmed"; 27
 * Nov: "i want larger hordes as the tier escales but also more threatening". On the tier curve (rules.ts
 * tierLifeScale) today's deepest heroes wall about tier 1,000, so the horde is whole there, not at tier 1,500 as the
 * wave's share alone had it. Up to tier 100, where the ladder's builds and every new Terror hero play, the field is as it was:
 * the cap is there for weaker heroes (HOR-3067). No hero's damage or defense moves (HOR-5902): only how many come at once.
 */
export const tierGrowth = (size: number) => {
  const from = tierMonsters(DEEP_FROM) / WAVES;
  return 1 + (FIELD_MOST - 1) * Math.min(1, Math.max(0, (size - from) / (tierMonsters(FIELD_FULL_TIER) / WAVES - from)));
};

/**
 * The most times waveField a tier's field holds, the tier's growth and the pace's together (HOR-8337): 240 standing for
 * the first wave to 450 by the ninth. From FIELD_FULL_TIER the tier alone stands there, and the pace adds nothing. On
 * the phone harness at 450 the monster art held as at 150 and frames kept 60 a second; at 2 the deep heroes cleared
 * nearly as fast with a quarter fewer standing (docs/balance/2026-11-26-terror-tier-field.md).
 */
export const FIELD_MOST = 3;

/** How many times waveField stand in a tier of waves of `size`, for a hero killing `pace` a minute: tierGrowth times paceGrowth, at most FIELD_MOST. */
export const fieldGrowth = (size: number, pace: number) => Math.min(FIELD_MOST, tierGrowth(size) * paceGrowth(pace));

/** The most standing for wave `wave`'s batches to come in a tier of waves of `size`, for a hero killing `pace` a minute: waveField's, grown by fieldGrowth. */
export const grownField = (wave: number, size: number, pace: number) => Math.round(waveField(wave) * fieldGrowth(size, pace));
/**
 * The longest a wave of the first eight holds the next back (nextWave), its rest coming with the next. With the cap
 * alone the harness's Assassin and Paladin, at 100-230 kills a minute, sat on one wave for minutes. The ninth waits for
 * its kills: the boss comes only for a tier all but cleared.
 */
export const WAVE_MOST = 60;
/** About how many seconds a wave takes to come in, a batch a second. */
export const WAVE_SECONDS = 12;
/** The act's seconds each wave stands for on its clock. */
export const WAVE_SPAN = ACT_LENGTH / WAVES;

/** Past this tier a tier's count climbs by DEEP_MONSTERS a tier too (HOR-8136); up to it, the slow climb alone. */
export const DEEP_FROM = 100;
/**
 * The monsters a tier past DEEP_FROM adds (HOR-8136): half of tier 700's slow-climb count (5,571) over its 600 tiers, so
 * tier 700 holds 1.5 times it.
 */
export const DEEP_MONSTERS = 5571 / 2 / 600;

/**
 * The monsters in a tier: 2,500, and 500 more each time tier + 10 doubles; past tier 100, DEEP_MONSTERS more a tier
 * (HOR-8136); rounded to a whole number of waves. 2,565 at tier 1, 2,997 at 10, 3,501 at 30, 4,230 at 100, 5,157 at
 * 200, 5,904 at 300, 7,191 at 500, 8,361 at 700. The slow climb alone (7,488 at 9,999) left the strongest heroes waiting
 * out the waves' hold at every depth: a monster's life climbs ×32 from tier 100 to 700 (its level ×4.9, /players ×6.6),
 * but they overkill it or take a share of it (Static Field, Corpse Explosion), so its life never slowed them. The count
 * does, as D2's Hell levels are denser than Normal's: every build pays for a body in kills
 * (docs/balance/2026-11-17-terror-difficulty.md, measured as D2a). The field that stands at once grows with it
 * (tierGrowth, HOR-8337).
 */
export function tierMonsters(tier: number) {
  const t = Math.max(1, tier);
  return Math.round((2500 + (500 * SimMath.log(1 + t / 10)) / Math.LN2 + DEEP_MONSTERS * Math.max(0, t - DEEP_FROM)) / WAVES) * WAVES;
}

/** The monsters a second's batch of a wave of `size` brings. */
export const waveBatch = (size: number) => Math.ceil(size / WAVE_SECONDS);

/** A tier run's waves as they stand: the wave coming (0-8), how many of it have come, and the kills and world time as it began. */
export interface Waves {
  size: number;
  wave: number;
  sent: number;
  /** What earlier waves cut short by WAVE_MOST hadn't sent: it comes with this one (waveDue). */
  carry: number;
  killsAt: number;
  startedAt: number;
  /** All nine are in and the ninth under WAVE_LEFT: the boss comes. */
  done: boolean;
  /** The seconds in a row of this wave whose batch the field refused though it had room for it (stage.ts, refusedOut). */
  refused: number;
  /**
   * How many waves there are, WAVES unset: Tools of the Trade's runs one at a time (HOR-8111, craftRun.ts), each as a
   * tier's ninth, its last, and `field` the most standing for its batches to come, in waveField's place.
   */
  of?: number;
  field?: number;
  /** What the HUD's wave row says it is, where it isn't the tier's (Tools of the Trade's: "Wave 3 of 7"). */
  label?: { wave: number; of: number };
  /**
   * Tools of the Trade's (HOR-8111): its one wave moves on as one of a tier's first eight (WAVE_NEXT's share standing,
   * the elites with them), never waiting on its last few, and at the latest `most` seconds in.
   */
  overlap?: true;
  most?: number;
}

/** How many waves `w` has: its own, else a tier's WAVES. */
const countOf = (w: Pick<Waves, 'of'>) => w.of ?? WAVES;

/**
 * The most standing for `w`'s batches to come: its own field (Tools of the Trade's), else waveField's for its wave,
 * grown by the tier and the hero's kill `pace` (grownField, HOR-8337) where a pace is given: a tier's waves, not The
 * Siege's (stage.ts).
 */
export const fieldOf = (w: Pick<Waves, 'wave' | 'field' | 'size'>, pace?: number) => w.field ?? (pace === undefined ? waveField(w.wave) : grownField(w.wave, w.size, pace));

/** Whether `w` is on its last wave, the ninth of a tier's, the boss's (or the pick's) wait after it. */
export const lastWave = (w: Pick<Waves, 'wave' | 'of'>) => w.wave === countOf(w) - 1;

/**
 * Whether `w`'s last wave is under way, one that holds on its elites (World.lastWave, HOR-9420): a tier's ninth or The
 * Siege's, not yet done. Not Tools of the Trade's (`overlap`): each of its waves is its last, but moves on as one of a
 * tier's first eight, its elites with it.
 */
export const lastWaveOn = (w: Pick<Waves, 'wave' | 'of' | 'overlap' | 'done'>) => !w.done && !w.overlap && lastWave(w);

/** A tier run's waves as its act begins at world time `now`, the run having made `kills` kills so far. */
export function startWaves(tier: number, kills: number, now: number): Waves {
  return { size: tierMonsters(tier) / WAVES, wave: 0, sent: 0, carry: 0, killsAt: kills, startedAt: now, done: false, refused: 0 };
}

/** The monsters this wave sends: its ninth of the tier, and what earlier waves cut short hadn't sent. */
export const waveDue = (w: Pick<Waves, 'size' | 'carry'>) => w.size + w.carry;

/** How many this second's batch sends: a WAVE_SECONDS-th of a wave, no more than is left of this one or there's `room` for. */
export function waveBatchNow(w: Waves, room: number) {
  return w.done ? 0 : Math.max(0, Math.min(waveBatch(w.size), waveDue(w) - w.sent, room));
}

/** The share of a wave that may stand, weighed, as wave `wave` (0-8) moves on: WAVE_NEXT, the ninth's WAVE_LEFT. */
export const waveLeft = (wave: number) => (wave === WAVES - 1 ? WAVE_LEFT : WAVE_NEXT);

/**
 * Moves on to the next wave at world time `now` once this one has all come in, what stands (`standing`, weighed by
 * standingWeight: the field's, leftovers of earlier waves and the act's own events counted in) weighs no more than
 * waveLeft's share of a wave, and it began WAVE_SECONDS - 1 ago at least; or, one of the first eight, whatever stands,
 * once it began WAVE_MOST ago, what hadn't come of it coming with the next. The ninth moves on, to the boss, only
 * cleared of all but its elites (`trash`, trashWeight, held to WAVE_LEFT), and with no champion or unique standing that
 * her side can hurt (`elites`, elitesStanding, HOR-3409). True when it moved.
 *
 * Without the hold (`hold` false: The Siege, HOR-8155, "Terror's waves without the hold"), one of the first eight moves on
 * once it has all come in, whatever stands: the next follows at the field's pace (waveField's room), so a fast killer
 * meets more monsters and a slow one a full field. The ninth still waits for the boss's door, as a tier's.
 */
export function nextWave(w: Waves, standing: number, kills: number, now: number, elites = 0, trash = standing, hold = true) {
  if (w.done) return false;
  const held = now - w.startedAt;
  const last = lastWave(w) && !w.overlap;
  const thin = last ? trash <= w.size * WAVE_LEFT : !hold || standing <= w.size * WAVE_NEXT;
  const cleared = w.sent >= waveDue(w) && thin && held >= WAVE_SECONDS - 1 && !(last && elites > 0);
  if (!cleared && (last || held < (w.most ?? WAVE_MOST))) return false;
  w.carry = Math.max(0, waveDue(w) - w.sent);
  w.wave++;
  w.sent = 0;
  w.killsAt = kills;
  w.startedAt = now;
  w.refused = 0;
  if (w.wave >= countOf(w)) w.done = true;
  return true;
}

/**
 * The seconds of the ninth's batches the field may refuse, though it has room for them, before what the ninth still
 * owes is counted out (refusedOut, HOR-3673).
 */
export const WAVE_REFUSED = 15;

/**
 * Counts out what the ninth wave still owes at world time `now` once it began WAVE_MOST ago and its batches were
 * refused WAVE_REFUSED seconds in a row though the field had room each of them, so up to the last (HOR-3673): its picks' look not in (a phone's art that
 * failed to load, the Minions of Destruction's on 20261028.1) or the ranged cap full where every pick of the area
 * fights from afar (the Throne's Stygian Furies, the Chaos Sanctuary's last Storm Casters and Oblivion Knights). The
 * ninth can't move on by time, and the act's clock goes by its kills: nothing came, nothing fell, the clock stood in
 * the same area and the boss never came. What a hero has no room for, the field full of what she hasn't killed, is
 * never counted out. True when it counted some out.
 */
export function refusedOut(w: Waves, now: number) {
  if (w.done || !lastWave(w) || w.sent >= waveDue(w) || now - w.startedAt < WAVE_MOST || w.refused < WAVE_REFUSED) return false;
  w.sent = waveDue(w);
  return true;
}

/**
 * What the boss waits on among `enemies` (HOR-3673): the waves' own standing (`ofWave`) and the champions and uniques
 * her side can hurt (`hurts`, elitesStanding's).
 */
export function holdingBoss<T extends Standing & Pick<Enemy, 'ofWave'>>(enemies: readonly T[], hurts: (e: T) => boolean) {
  return enemies.filter((e) => counts(e) && (e.ofWave || (isElite(e) && hurts(e))));
}

/**
 * The act's clock at `kills`: each wave's WAVE_SPAN run through as its monsters fall, up to the next wave's start
 * (reached when all but waveLeft's share of it have fallen), and ACT_LENGTH, the boss's coming, once the ninth is done:
 * till then it stops a moment short of him. It never goes back: kills only climb, and a wave begins where the last
 * one's span ends.
 */
export function waveClock(w: Waves, kills: number) {
  if (w.done) return ACT_LENGTH;
  const fallen = Math.min(1, Math.max(0, (kills - w.killsAt) / (w.size * (1 - (lastWave(w) ? WAVE_LEFT : WAVE_NEXT)))));
  return Math.min(WAVE_SPAN * (w.wave + fallen), ACT_LENGTH - BOSS_HELD);
}

/** How far short of ACT_LENGTH the clock stops till the ninth wave is done (waveClock). */
const BOSS_HELD = 0.5;

/** The fastest a tier's nine waves can go by, each held WAVE_SECONDS - 1 at least (nextWave): the boss comes no sooner. */
export const FASTEST_WAVES = WAVES * (WAVE_SECONDS - 1);

/**
 * The HUD's wave row (d2hud.ts): "Wave 3 of 9 · 212 left", the wave's monsters to come and what stands, weighed as the
 * waves weigh it (standingWeight, HOR-3409); none once the boss is due.
 */
export function waveLine(s: { wave: number; of: number; left: number; done: boolean; elites?: number } | null) {
  if (!s || s.done) return '';
  const line = `Wave ${s.wave} of ${s.of} · ${s.left} left`;
  // The ninth names the elites the boss waits for, those she can hurt (HOR-3409); once its own are all down, only them
  // (HOR-3529: an elite pack or an event's isn't the wave's, so "left" doesn't count it).
  if (s.wave < s.of || !s.elites) return line;
  const elites = `${s.elites} ${s.elites === 1 ? 'elite' : 'elites'}`;
  return s.left ? `${line} · ${elites}` : `Wave ${s.wave} of ${s.of} · ${elites} left`;
}
