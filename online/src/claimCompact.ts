// A proven run's item claims compacted, and a board run's verdict detail pruned, 30 days on (HOR-9281, the lead's 10 Dec
// follow-up to verdictPrune.ts: live's disk still grew ~4.9 GiB a day, 1.05 of it run_items). Server-only: nothing a
// player sees reads either.
// - **What a claim keeps:** run_items holds each item a run's batches brought, its id, act, hash (the version the batch
//   held) and rarity, ~203 bytes a row with its two indexes. Compacted, it's the id, run and act alone (`claims_kept`,
//   by id, ~46 bytes): what logItems.ts `CLAIMS` reads for a hero's gear (the gear's holds, a refused run's taint, a
//   place's gear origins: which runs and acts each piece came in, with their proof), and what a moderator's look at the
//   run lists (replays.ts, `claims`: act and id).
// - **Why the hash and rarity are no longer needed:** they're read as a run ends (its statistics, its luck), by a replay
//   of the run (`claims`: what the judge holds the replay's items to) and for a refused run (`madeByReplay`,
//   `faultRefused`: which items its replay made). A run is compacted only once it's proven and its logs are gone
//   (`runs.archived` = 2, settleRun): no replay can play it again, so it can't be judged or refused again, and every
//   reader of a hash is past. The within-a-save duplicate check (runs.ts `gains.duplicates`) reads the save, not claims.
// - **A board run's verdicts:** verdictPrune.ts keeps a run on a board whole (the 8 Dec rule). With logs gone it's past
//   every reader of a verdict's detail as any proven run is (the judge as it's applied; `madeByReplay` and
//   `faultRefused` for a refused run), so at `prune-boards` 2 it loses its `marks` and `items` as verdictPrune.ts's do.
// - **Kept whole** (`compactable`): any run verdictPrune.ts's `eligibleRuns` keeps (unproven, hidden, locked, a job open
//   or held, an act refused, a hold, refusal, chain, audit, check, Charsi's or the Forge's mark: refused_items,
//   faulted_items, refused_cuts, craft_takes...), one whose logs are still here or in R2, and one with an errored job (a
//   moderator's `replay-again` may ask it again). Asked again VERDICT_KEEP_MS on.
// - **Scheduled** as a run is proven (verdictPrune.ts `schedulePrune`, `compact_due`), and every proven run from before
//   once, by the first pass with either dial on (`fillCompact`): due at its proof + VERDICT_KEEP_MS, or now where no
//   proof time is known.
// - **The dials** `prune-claims` and `prune-boards` (replayCost.ts): 0 off (the default), 1 a dry run that writes no
//   claim, verdict or schedule change (the one-off fill of the schedule apart: it's read by nothing else) and logs what a
//   pass would compact and free, 2 applied. A run leaves the schedule once each that applies to it is applied.
import type { Env, Mode } from './env.ts';
import { replayDials } from './replayCost.ts';
import { eligibleRuns, ensureBackfill, onBoards, PRUNE_APPLY, PRUNE_OFF, PRUNE_PASS_MOST, prunable, VERDICT_KEEP_MS } from './verdictPrune.ts';

/** The bytes a claim's row took and takes compacted (measured on live, 10 Dec): what a pass logs as freed. */
export const CLAIM_ROW_BYTES = 203;
export const KEPT_ROW_BYTES = 46;

/** Logs deleted with the run proven (replays.ts `runs.archived`). */
const LOGS_DELETED = 2;

/**
 * Of runs `ids`, those whose claims (and, on a board, verdicts' detail) may go now: verdictPrune.ts's `eligibleRuns`,
 * with their logs deleted and no job of theirs errored.
 */
export function compactable(sql: SqlStorage, ids: readonly string[]): string[] {
  const eligible = eligibleRuns(sql, ids);
  if (!eligible.length) return [];
  return sql
    .exec<{ id: string }>(
      `SELECT r.id FROM runs r WHERE r.id IN (SELECT value FROM json_each(?)) AND r.archived = ${LOGS_DELETED}
         AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = r.id AND j.state = 'error') ORDER BY r.id`,
      JSON.stringify(eligible),
    )
    .toArray()
    .map((r) => r.id);
}

/**
 * Every proven run from before scheduled (once an object, its row in prune_backfill): due at its last act's proof (else
 * its last replay done) + VERDICT_KEEP_MS, or now. The runs scheduled.
 */
export function fillCompact(sql: SqlStorage, now: number): number {
  ensureBackfill(sql);
  sql.exec("INSERT OR IGNORE INTO prune_backfill (pass) VALUES ('compact')");
  if (sql.exec<{ done: number }>("SELECT done FROM prune_backfill WHERE pass = 'compact'").one().done) return 0;
  const before = sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM compact_due').one().n;
  sql.exec(
    `INSERT OR IGNORE INTO compact_due (run, due) SELECT r.id, COALESCE(
       COALESCE((SELECT MAX(at) FROM act_proofs p WHERE p.run = r.id AND p.state = 'proven'), (SELECT MAX(done) FROM replay_jobs j WHERE j.run = r.id AND j.state = 'done')) + ?, ?)
     FROM runs r WHERE r.proof = 'proven'`,
    VERDICT_KEEP_MS,
    now,
  );
  const scheduled = sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM compact_due').one().n - before;
  sql.exec("UPDATE prune_backfill SET done = 1, scheduled = ?, runs = ? WHERE pass = 'compact'", scheduled, scheduled);
  return scheduled;
}

export interface CompactResult {
  /** Each dial's: off, dry or applied. */
  claimsMode: 'off' | 'dry' | 'applied';
  boardsMode: 'off' | 'dry' | 'applied';
  /** Runs due this pass, and of them those compactable (the rest asked again VERDICT_KEEP_MS on). */
  runs: number;
  compactable: number;
  /** Claims' rows compacted (or that would be), and the bytes that frees (CLAIM_ROW_BYTES less KEPT_ROW_BYTES each). */
  claims: number;
  claimBytes: number;
  /** Board runs among them, their verdicts that lose detail (or would) and the bytes. */
  boardRuns: number;
  jobs: number;
  bytes: number;
  /** Runs done with: out of the schedule. */
  finished: number;
}

const modeOf = (dial: number): CompactResult['claimsMode'] => (dial <= PRUNE_OFF ? 'off' : dial < PRUNE_APPLY ? 'dry' : 'applied');

/**
 * A pass (a run's end, after verdictPrune.ts's): up to `most` runs due, each compactable one's claims compacted
 * (`prune-claims`) and, on a board, its verdicts' detail pruned (`prune-boards`); a run kept, or one a dial below 2 left
 * something of, asked again VERDICT_KEEP_MS on. Nothing with both dials off, in Hardcore or while the account is shut;
 * a dial at 1 writes nothing of its own and counts. Null where nothing was due (or D1 didn't answer: every run kept).
 */
export async function compactRuns(sql: SqlStorage, env: Env, mode: Mode, shut: boolean, now: number, most = PRUNE_PASS_MOST): Promise<CompactResult | null> {
  if (mode === 'hardcore' || shut) return null;
  const dials = await replayDials(env, now);
  const claimsMode = modeOf(dials.pruneClaims);
  const boardsMode = modeOf(dials.pruneBoards);
  if (claimsMode === 'off' && boardsMode === 'off') return null;
  fillCompact(sql, now);
  const due = sql.exec<{ run: string }>('SELECT run FROM compact_due WHERE due <= ? ORDER BY due LIMIT ?', now, most).toArray().map((r) => r.run);
  if (!due.length) return null;
  const asked = compactable(sql, due);
  const boards = await onBoards(env, asked);
  if (!boards) return null;
  // Read again after D1's answer (the object took other calls meanwhile): only what's still compactable now goes, and
  // only what D1 was asked of.
  const going = new Set(compactable(sql, asked));
  const result: CompactResult = { claimsMode, boardsMode, runs: due.length, compactable: going.size, claims: 0, claimBytes: 0, boardRuns: 0, jobs: 0, bytes: 0, finished: 0 };
  for (const run of going) {
    if (claimsMode !== 'off') {
      const n = sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM run_items WHERE run = ?', run).one().n;
      result.claims += n;
      result.claimBytes += n * (CLAIM_ROW_BYTES - KEPT_ROW_BYTES);
      if (claimsMode === 'applied' && n) {
        sql.exec('INSERT OR IGNORE INTO claims_kept (id, run, act) SELECT id, run, act FROM run_items WHERE run = ?', run);
        sql.exec('DELETE FROM run_items WHERE run = ?', run);
      }
    }
    if (boards.has(run)) {
      result.boardRuns++;
      if (boardsMode !== 'off') {
        for (const job of prunable(sql, run, now)) {
          result.jobs++;
          result.bytes += job.verdict.length - job.text.length;
          if (boardsMode === 'applied') sql.exec('UPDATE replay_jobs SET verdict = ? WHERE id = ? AND verdict = ?', job.text, job.id, job.verdict);
        }
      }
    }
  }
  // A dry run writes no schedule (the next pass reads the same runs again, as verdictPrune.ts's does).
  if (claimsMode === 'applied' || boardsMode === 'applied') {
    for (const run of due) {
      const done = going.has(run) && claimsMode === 'applied' && (!boards.has(run) || boardsMode === 'applied');
      if (done) {
        result.finished++;
        sql.exec('DELETE FROM compact_due WHERE run = ?', run);
      } else sql.exec('UPDATE compact_due SET due = ? WHERE run = ?', now + VERDICT_KEEP_MS, run);
    }
  }
  console.log(JSON.stringify({ compactRuns: result }));
  return result;
}
