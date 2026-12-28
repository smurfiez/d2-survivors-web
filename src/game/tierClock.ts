// A Terror tier's time limit (HOR-3409, the owner's of 26 Oct: "i want to avoid zero dps builds"): its boss must fall
// within TIER_TIME_LIMIT of the tier's start, or the tier is lost as a death (Game.ts die): the climb, the claims and the
// leaderboard take it as one. Every tier run has it, a replay's (HOR-1333) and the Cow tier's too.
//
// - The clock is the clear's own (Game.ts difficultyTime), the one the HUD shows and the leaderboard's time is, so the
//   limit and a clear's time agree. It stands still under the menus, the cards and the loading screens, as the world's
//   does, and runs in Tristram off a tier's Act I, as the clear's time does.
// - The HUD's clock shows the limit beside it in a tier, "4:12 / 10:00", red in its last minute, and a notice says so as
//   the minute begins (TIME_WARNING_TEXT).
// - The boss's fall stops it (Game.ts won): a tier cleared at 9:59 is cleared.
import { TIER_TIME_LIMIT } from '../leaderboard/rules.ts';

export { TIER_TIME_LIMIT };

/** How long before the limit the notice warns, and the clock turns red (seconds). */
export const TIME_WARNING = 60;

/** The notice as TIME_WARNING is left. */
export const TIME_WARNING_TEXT = 'One minute left to clear the tier';

/** The end screen's title when time ran out, in "You have died"'s place. */
export const TIME_UP_TITLE = 'Time ran out';

/** The end screen's line under it, in the blow's place: what the limit is (TIER_TIME_LIMIT, tests/tierClock.test.ts). */
export const TIME_UP_LINE = "A Terror tier's boss must fall within 10 minutes";

/** Whether the tier's clock is in its last TIME_WARNING, where the HUD's turns red. */
export const lastMinute = (time: number) => time >= TIER_TIME_LIMIT - TIME_WARNING;

/** One tier run's limit as its clock runs (Game.ts update): made again with each run. */
export class TierClock {
  private warned = false;

  /** At the tier's clock `time`: 'over' at the limit, 'warn' once as its last minute begins, else null. */
  step(time: number): 'warn' | 'over' | null {
    if (time >= TIER_TIME_LIMIT) return 'over';
    if (this.warned || !lastMinute(time)) return null;
    this.warned = true;
    return 'warn';
  }
}
