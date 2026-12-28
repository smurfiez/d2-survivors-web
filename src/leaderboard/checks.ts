// A Terror tier run's checkpoints (HOR-5971, docs/reference/leaderboard.md#checkpoints): while a tier is played, the game
// sends the hero as she stands at irregular moments on the game clock (Game.ts sendCheck, POST /checks), and the
// service holds each to the legit rules (server/leaderboardChecks.ts). As the tier's clear comes in, a failed checkpoint
// refuses it, and too few seen leave it unverified (`unseen`). So gear worn for the fight and swapped out before the boss
// falls is seen. One that gets no answer is saved and sent before its clear (leaderboardSend.ts), each sealed onto the
// one before (lateSeal). Pure: the game and the service both use it.
import { hmac } from './sha256.ts';

/** The mean gap between two checkpoints, in seconds of the game clock. */
export const CHECK_MEAN = 30;
/** The shortest gap drawn. */
export const CHECK_MIN = 3;
/**
 * The longest gap drawn: 60 s, where 90 left one legit run in a hundred unseen at 10 minutes with one checkpoint in
 * twenty lost and never sent again (the review of 3 Nov; docs/reference/leaderboard.md#checkpoints has the numbers).
 */
export const CHECK_MAX = 60;
/** The longest stretch of a run's clock the service may have seen no checkpoint in (its start and clear count as seen). */
export const MAX_UNSEEN = 150;
/** At least one checkpoint for each this many seconds of a run's time (the owner's call of 3 Nov: 90, where 60 left a few legit runs short). */
export const CHECK_EVERY = 90;

/**
 * The next gap, in seconds: drawn from an exponential spread of mean CHECK_MEAN, which has no memory, so past CHECK_MIN
 * the moment after a checkpoint is no safer than any other. Clamped to CHECK_MIN..CHECK_MAX.
 */
export function nextGap(random: () => number) {
  const gap = -CHECK_MEAN * Math.log(1 - random());
  return Math.min(CHECK_MAX, Math.max(CHECK_MIN, Number.isFinite(gap) ? gap : CHECK_MAX));
}

/**
 * Whether a checkpoint goes now, at `time` on the game clock, and when the next is due. `next` null (a tier begun or
 * resumed) or further away than CHECK_MAX (a resumed run's clock went back): the first is due CHECK_MIN on, so a save
 * and its CONTINUE leave no stretch unseen past a gap.
 */
export function checkDue(next: number | null, time: number, random: () => number): { send: boolean; next: number } {
  if (next === null || next > time + CHECK_MAX) return { send: false, next: time + CHECK_MIN };
  if (time < next) return { send: false, next };
  return { send: true, next: time + nextGap(random) };
}

/**
 * Whether the checkpoints seen at run-clock `ats` cover a run of `time` seconds: no stretch past MAX_UNSEEN unseen
 * between its start, each checkpoint and the clear, and at least one for each CHECK_EVERY seconds. A checkpoint dated
 * past the clear counts for nothing.
 */
export function covered(ats: readonly number[], time: number) {
  const seen = ats.filter((at) => at >= 0 && at <= time).sort((a, b) => a - b);
  let last = 0;
  for (const at of [...seen, time]) {
    if (at - last > MAX_UNSEEN) return false;
    last = at;
  }
  return seen.length >= Math.floor(time / CHECK_EVERY);
}

/**
 * The key a saved checkpoint is sealed under (HOR-5971). Not a secret, as the save's seal's isn't (saveSeal.ts): it
 * makes forging a run's checkpoints take work, never proof.
 */
const LATE_KEY = 'd2s/late-checks/1:Bloodwitch-Fangskin-Witchmaker-Stormtree-Hephasto';

/**
 * A saved checkpoint's seal: an HMAC over the one before's (`prev`: the run id for the first) and the record's JSON as
 * sent. So each follows from the one before, and a record changed, left out or moved breaks every seal after it.
 */
export const lateSeal = (prev: string, record: string) => hmac(LATE_KEY, `${prev}\n${record}`);

/** The longest gap a thinned run's saved checkpoints keep between two (thinned): under CHECK_EVERY and MAX_UNSEEN. */
export const THIN_GAP = 75;

/**
 * Which of a run's saved checkpoints a thinning keeps, by their run-clock times in the order made (`times`): the first
 * and the last, each where the clock went back (a resume) and the one before it, and otherwise one at most THIN_GAP
 * after the last kept. What was a gap past THIN_GAP stays one; nothing is opened past it.
 */
export function thinned(times: readonly number[]): boolean[] {
  const keep = times.map(() => false);
  let last = -Infinity;
  for (let i = 0; i < times.length; i++) {
    const edge = i === 0 || i === times.length - 1 || times[i] < times[i - 1] || times[i + 1] < times[i];
    if (edge || times[i + 1] - last > THIN_GAP) {
      keep[i] = true;
      last = times[i];
    }
  }
  return keep;
}
