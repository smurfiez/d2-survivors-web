// A run's last boss (HOR-965): Baal, or a Terror tier's. His death opens a portal as every act boss's does, and his
// screen (Baal's, or TERROR TIER N CLEARED) comes only through it, the player looting at her own pace meanwhile. What
// the win is worth is the save's as he falls, so nothing between the fall and the portal can take it back (a death, a
// closed tab, Save and Exit); the hero kept for what comes next is kept again as she walks in, with what she picked up.
//
// At the fall (winAtFall), once:
// - the run's clock stops: its time and its best time are the fall's (Game.wonAt);
// - Baal: the difficulty is slain and the next one opened, and on Hell the Terror tiers; a tier: it's cleared, the next
//   one open, its offers new;
// - the hero as she stands is banked (HOR-2240, meta.ts bankHero): a waypoint row starts her from there, and a death
//   sends her back there;
// - the saved run goes, as a death's does: there is nothing left to CONTINUE.
//
// Through the portal (winAtPortal): the floor's gold and chests are swept up first (Game.collectFloorLoot,
// HOR-857/886; its gear stays where it fell, HOR-1238), then the hero is banked again over the fall's, her level now on
// his screen. Pure, for the tests.
import { simRandom } from './simRandom.ts';
import type { ClassName } from './classes/kit.ts';
import { nextDifficulty, type Difficulty } from './difficulty.ts';
import { bankHero, markWaves, recordBestTime, slayBaal, unlockAfter, type Save, type Whose } from './meta.ts';
import type { SavedRun } from './resume.ts';
import { uberDown } from './pandemonium.ts';
import { openTerror, replayCleared, tierCleared, terrorOf } from './terror.ts';

/** The run whose last boss has fallen, as the save needs it. */
export interface WinRun {
  cls: ClassName;
  difficulty: Difficulty;
  /** World time as he fell: the run's clock stops here. */
  time: number;
  /** The world time the run went on into its difficulty at, or null (meta.ts recordBestTime). */
  continuedAt: number | null;
  /** The Terror tier the run plays, or null. */
  tier: number | null;
  /** Whether the tier run is a replay of a cleared tier (HOR-1333): outside the climb. */
  replay?: boolean;
  /**
   * The tier run's time as he fell (Game.ts difficultyTime): a fast clear opens tiers past the next (HOR-2134). None for
   * Uber Tristram's (HOR-6643): with no waves, his clear opens the next tier alone.
   */
  tierTime?: number;
  /** Whether the run counts: not a ?t= test start, nor a ?terror= test tier. */
  counts: boolean;
  /** The hero as she stands now (resume.ts takeSnapshot). */
  snapshot: () => SavedRun;
  /** Whose run it is (HOR-2240): the class's hero's, or a retired copy's playing out hers. Unset: the hero's. */
  whose?: Whose;
}

/** What the fall left for the screen through the portal. */
export type Won =
  | {
      kind: 'baal';
      /** World time as he fell. */
      at: number;
      /** The difficulty his death opened, or null (open already, or none past Hell). */
      opened: Difficulty | null;
      /** The hero banked as he fell (HOR-2240), the difficulty past his, and whether her first-time notice is still to show (HOR-532). */
      kept: { level: number; next: Difficulty; note: boolean } | null;
      /** Hell's: the hero banked for the Terror tiers too (HOR-558), and whether their notice is still to show. */
      terror: { level: number; note: boolean } | null;
    }
  | {
      kind: 'tier';
      at: number;
      tier: number;
      /** The class's best tier and the tier open, as the clear left them. */
      best: number;
      open: number;
      /** A replay's clear (HOR-1333): the best and the tier open as they were. */
      replay?: true;
      /** An uber's past terror.ts UBER_TIER_CAP (HOR-6485), played below the tier open: it opens none. */
      below?: true;
    };

/**
 * The last boss has fallen: the win goes into the save now, whatever comes before the portal. `noteDue` says whether
 * the hero's first-time notice is still to show (betaNote.ts keptNoteDue), asked only on a difficulty with one past it.
 * Baal on any difficulty, and every tier cleared, banks her as she stands (HOR-2240): she is the class's one hero, so
 * always (HOR-2231's rule weighed copies). The caller ends the saved run and writes the save.
 */
export function winAtFall(save: Save, run: WinRun, noteDue: () => boolean = () => false): Won {
  const { cls, difficulty, time } = run;
  const whose = run.whose ?? 'hero';
  if (run.tier !== null) {
    const record = terrorOf(save, cls);
    // A replay's clear (HOR-1333) banks her and moves nothing of the ladder: no best, no tier opened, no new offers.
    // An uber's run past UBER_TIER_CAP (HOR-6485) plays below the tier open: its clear opens none either.
    const below = !run.replay && !!record && record.open > run.tier;
    let ladder = { best: record?.best ?? 0, open: run.replay || below ? (record?.open ?? run.tier) : run.tier + 1 };
    // A Pandemonium level's uber fallen (HOR-8936): the level is done this cycle now, not as its set was spent.
    const uber = !run.replay && record?.playing !== undefined ? record.offers[record.playing]?.uber : undefined;
    if (run.counts) {
      bankHero(save, run.snapshot(), whose);
      ladder = (run.replay ? replayCleared(save, cls) : tierCleared(save, cls, run.tier, simRandom, run.tierTime)) ?? ladder;
      if (uber) uberDown(save, uber);
    }
    return { kind: 'tier', at: time, tier: run.tier, ...ladder, ...(run.replay && { replay: true as const }), ...(below && { below: true as const }) };
  }
  const won: Won = { kind: 'baal', at: time, opened: null, kept: null, terror: null };
  if (!run.counts) return won;
  won.opened = unlockAfter(save, cls, difficulty);
  slayBaal(save, cls, difficulty);
  recordBestTime(save, difficulty, time, run.continuedAt);
  const snapshot = run.snapshot();
  bankHero(save, snapshot, whose);
  const level = snapshot.run.level;
  const next = nextDifficulty(difficulty);
  if (next) won.kept = { level, next, note: noteDue() };
  else {
    won.terror = { level, note: openTerror(save, cls) };
    // The tiers open on this build: its ladders are the waves', and the restart never runs on the save (HOR-3097).
    markWaves(save);
  }
  return won;
}

/**
 * The hero walks into the last boss's portal (or the page is left before she does): she's banked again over the fall's,
 * with the levels, build and belt she has now, and his screen names her level. What the save holds of the win itself
 * is the fall's, untouched. The caller has swept the floor first, and writes the save.
 */
export function winAtPortal(save: Save, run: WinRun, won: Won): Won {
  if (!run.counts) return won;
  const snapshot = run.snapshot();
  bankHero(save, snapshot, run.whose ?? 'hero');
  if (won.kind === 'baal') for (const line of [won.kept, won.terror]) if (line) line.level = snapshot.run.level;
  return won;
}

/** The run's clock: world time `now`, or as the last boss fell once he has (`wonAt`). */
export const runClock = (now: number, wonAt: number | null) => wonAt ?? now;
