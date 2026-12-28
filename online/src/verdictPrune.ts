// A proven run's verdict detail pruned 30 days on (HOR-9281, the lead's rules on the owner's 8 Dec word: "the disk we
// have is FOREVER"): the `marks` and `items` of its replays' verdicts, by far most of a verdict (each mark the replay's
// save held, each item version it made), go; everything else stays, so the verdict's summary still says what it judged,
// how far, at what level (restoreRecords.ts provenLevel reads `reach`), which simulation, and when it was pruned.
// - **What reads them, and why they're no longer needed:** a verdict's marks and items are read as it's applied (the
//   judge, replayJob.ts, and `refusedFacts`), and for a refused run (`madeByReplay`, `faultRefused`). A proven run's
//   verdicts are applied, its logs gone with its proof (`settleRun`): it's never replayed or judged again, so nothing
//   reads them but a moderator's look, which shows the summary.
// - **Scheduled as a run is proven** (`schedulePrune`, `prune_due`): a row a run, due VERDICT_KEEP_MS later; never in
//   Hardcore (the ladder's tails: kept as retire.ts keeps them).
// - **Pruned as the account plays** (`pruneVerdicts`, at each run's end beside storeSweep.ts): at most PRUNE_PASS_MOST
//   runs due a pass, only where the run is still proven and nothing holds it (`eligibleRuns`): not hidden or locked, no
//   job of it open, held or holding, no refusal, hold, chain, audit, check or moderator's mark on it; and on no board
//   (D1's board_runs, board_runs_reset, siege_runs, siege_runs_reset: every ranked clear, a reset's archive, The Siege's).
//   A run kept is asked again VERDICT_KEEP_MS later; a D1 that doesn't answer keeps them all for the next pass.
// - **The runs proven before 20261209.1** (`backfillPrune`, at each run's end before the prune): schedulePrune only came
//   with that build, so nothing had scheduled them. At most BACKFILL_PASS_MOST of the account's proven runs a pass, by id
//   from where the last pass stopped (`prune_backfill`, a row for the backfill and one for its dry run, with their
//   counts), each the prune would take now (`eligibleRuns`, `onBoards`) scheduled at its proof + VERDICT_KEEP_MS (its
//   last act proven, else its last replay done), or now where neither is known. Hardcore, a run already scheduled and
//   one kept (held, on a board...) are passed over, the last for good: the prune would keep it too. A D1 that doesn't
//   answer leaves the cursor where it was.
// - **The dial** `prune-verdicts` (replayCost.ts): 0 off (the default), 1 a dry run that writes no verdict and no
//   prune_due (the backfill keeps only its own cursor and counts, as storeSweep.ts's dry run does) and logs what a pass
//   would schedule and free, 2 applied. Each verdict written only where it's still the text read.
import type { Env, Mode } from './env.ts';
import { readPacked } from './packed.ts';
import { replayDials } from './replayCost.ts';

/** How long a proven run's verdict detail is kept: one constant. */
export const VERDICT_KEEP_MS = 30 * 24 * 3600_000;

/** The runs a pass looks at most. */
export const PRUNE_PASS_MOST = 50;

/** The verdict fields pruned: the detail only the judge reads, as a verdict is applied. */
export const PRUNED_FIELDS = ['marks', 'items'] as const;

/** The `prune-verdicts` dial's settings. */
export const PRUNE_OFF = 0;
export const PRUNE_DRY = 1;
export const PRUNE_APPLY = 2;

export function ensurePruneDue(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS prune_due (run TEXT PRIMARY KEY, due INTEGER NOT NULL) WITHOUT ROWID');
  sql.exec('CREATE INDEX IF NOT EXISTS prune_due_due ON prune_due (due)');
  // The same schedule for claimCompact.ts (HOR-9281): a run's claims and, on a board, its verdicts' detail.
  sql.exec('CREATE TABLE IF NOT EXISTS compact_due (run TEXT PRIMARY KEY, due INTEGER NOT NULL) WITHOUT ROWID');
  sql.exec('CREATE INDEX IF NOT EXISTS compact_due_due ON compact_due (due)');
}

/**
 * Run `run` proven at `now`: its verdicts' detail due VERDICT_KEEP_MS on, and its claims' compaction (claimCompact.ts);
 * once each: a run settled again keeps its first.
 */
export function schedulePrune(sql: SqlStorage, mode: Mode, run: string, now: number) {
  if (mode === 'hardcore') return;
  sql.exec('INSERT OR IGNORE INTO prune_due (run, due) VALUES (?, ?)', run, now + VERDICT_KEEP_MS);
  sql.exec('INSERT OR IGNORE INTO compact_due (run, due) VALUES (?, ?)', run, now + VERDICT_KEEP_MS);
}

/** The tables any row of which for a run keeps its verdicts whole (a hold, refusal, chain, audit, check or mark). */
const KEEPING = ['replay_holds', 'refusal_holds', 'replay_chains', 'chain_soft', 'chain_unread', 'player_audits', 'player_refusals', 'modified_runs', 'silent_ends', 'system_rechecks', 'shut_runs', 'refused_items', 'refused_cuts', 'faulted_items', 'gapped_rows', 'craft_takes'];

/**
 * Of runs `ids`, those whose verdicts may lose their detail now, the boards apart (`onBoard`): proven and ended, shown,
 * not locked, every job of it settled (done, retired or errored) and followed up (`applied`: replays.ts followVerdict
 * reads its verdict till it is) and none holding a place, no act of it refused, and no
 * row of it in a table that keeps it (KEEPING; one this object hasn't made keeps nothing).
 */
export function eligibleRuns(sql: SqlStorage, ids: readonly string[]): string[] {
  if (!ids.length) return [];
  const have = new Set(sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").toArray().map((t) => t.name));
  const keeping = KEEPING.filter((t) => have.has(t))
    .map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} k WHERE k.run = r.id)`)
    .join(' ');
  return sql
    .exec<{ id: string }>(
      `SELECT r.id FROM runs r WHERE r.id IN (SELECT value FROM json_each(?)) AND r.proof = 'proven' AND r.ended IS NOT NULL
         AND r.hidden = 0 AND r.locked = 0
         AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = r.id AND (j.state NOT IN ('done', 'retired', 'error') OR j.applied = 0))
         ${have.has('replay_holds') ? 'AND NOT EXISTS (SELECT 1 FROM replay_jobs j JOIN replay_holds h ON h.job = j.id WHERE j.run = r.id)' : ''}
         AND NOT EXISTS (SELECT 1 FROM act_proofs p WHERE p.run = r.id AND +p.state != 'proven')
         ${keeping}
       ORDER BY r.id`,
      JSON.stringify(ids),
    )
    .toArray()
    .map((r) => r.id);
}

/** Of runs `ids`, those with a row on any board, or null where D1 didn't answer (every run kept). */
export async function onBoards(env: Env, ids: readonly string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set();
  const list = JSON.stringify(ids);
  try {
    const { results } = await env.DB.prepare(
      `SELECT id FROM board_runs WHERE id IN (SELECT value FROM json_each(?1))
       UNION SELECT id FROM board_runs_reset WHERE id IN (SELECT value FROM json_each(?1))
       UNION SELECT id FROM siege_runs WHERE id IN (SELECT value FROM json_each(?1))
       UNION SELECT id FROM siege_runs_reset WHERE id IN (SELECT value FROM json_each(?1))`,
    )
      .bind(list)
      .all<{ id: string }>();
    return new Set(results.map((r) => r.id));
  } catch (error) {
    console.warn(`[prune] the boards not read, every run kept: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** A verdict's summary: every field but the detail (`PRUNED_FIELDS`), and when it was pruned; null where it has no detail. */
export function verdictSummary(verdict: unknown, now: number): Record<string, unknown> | null {
  if (!verdict || typeof verdict !== 'object' || Array.isArray(verdict)) return null;
  const v = verdict as Record<string, unknown>;
  if (!PRUNED_FIELDS.some((f) => f in v)) return null;
  const kept: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (!(PRUNED_FIELDS as readonly string[]).includes(k)) kept[k] = x;
  kept.pruned = now;
  return kept;
}

/** Run `run`'s verdicts that would lose their detail now: each job's id, its verdict as stored, and its summary's text. */
export function prunable(sql: SqlStorage, run: string, now: number): { id: string; verdict: string; text: string }[] {
  const out: { id: string; verdict: string; text: string }[] = [];
  for (const job of sql.exec<{ id: string; verdict: string }>("SELECT id, verdict FROM replay_jobs WHERE run = ? AND state = 'done' AND verdict IS NOT NULL AND applied IS NOT 0", run).toArray()) {
    const summary = verdictSummary(readPacked(job.verdict), now);
    if (!summary) continue;
    const text = JSON.stringify(summary);
    if (text.length < job.verdict.length) out.push({ ...job, text });
  }
  return out;
}

export interface PruneResult {
  dry: boolean;
  runs: number;
  pruned: number;
  kept: number;
  jobs: number;
  bytes: number;
}

/**
 * A pass (a run's end): up to `most` runs due, their verdicts' detail pruned where nothing keeps them (`eligibleRuns`,
 * `onBoards`), the rest asked again VERDICT_KEEP_MS on. Nothing with the dial off, in Hardcore or while the account is
 * shut (hidden or banned); with it at
 * PRUNE_DRY, nothing written and what would go logged. Null where nothing was due.
 */
export async function pruneVerdicts(sql: SqlStorage, env: Env, mode: Mode, shut: boolean, now: number, most = PRUNE_PASS_MOST): Promise<PruneResult | null> {
  // A hidden or banned account keeps every verdict whole while it's shut (a moderator may look at any of it).
  if (mode === 'hardcore' || shut) return null;
  const dial = (await replayDials(env, now)).pruneVerdicts;
  if (dial <= PRUNE_OFF) return null;
  const dry = dial < PRUNE_APPLY;
  const due = sql.exec<{ run: string }>('SELECT run FROM prune_due WHERE due <= ? ORDER BY due LIMIT ?', now, most).toArray().map((r) => r.run);
  if (!due.length) return null;
  const boards = await onBoards(env, eligibleRuns(sql, due));
  if (!boards) return null;
  // Read again after D1's answer (the object took other calls meanwhile): only what's still eligible now goes.
  const going = new Set(eligibleRuns(sql, due).filter((id) => !boards.has(id)));
  const result: PruneResult = { dry, runs: due.length, pruned: going.size, kept: due.length - going.size, jobs: 0, bytes: 0 };
  for (const run of going) {
    for (const job of prunable(sql, run, now)) {
      result.jobs++;
      result.bytes += job.verdict.length - job.text.length;
      if (!dry) sql.exec('UPDATE replay_jobs SET verdict = ? WHERE id = ? AND verdict = ?', job.text, job.id, job.verdict);
    }
  }
  if (!dry) {
    for (const run of due) {
      if (going.has(run)) sql.exec('DELETE FROM prune_due WHERE run = ?', run);
      else sql.exec('UPDATE prune_due SET due = ? WHERE run = ?', now + VERDICT_KEEP_MS, run);
    }
  }
  console.log(JSON.stringify({ pruneVerdicts: dry ? 'dry' : 'applied', ...result }));
  return result;
}

/** The proven runs a backfill pass reads at most (each one's verdicts read once more by its dry run). */
export const BACKFILL_PASS_MOST = 50;

/** A backfill's counts: a pass's, or its totals. */
export type BackfillCounts = {
  /** Proven runs read (Hardcore's never, nor one already scheduled). */
  runs: number;
  /** Of them, those scheduled: the prune would take them now. */
  scheduled: number;
  /** Of those, the ones due at once (proven VERDICT_KEEP_MS ago or more, or with no proof time known). */
  dueNow: number;
  /** Their verdicts that lose detail, and the bytes that frees (`dueNowBytes` of the ones due at once). */
  jobs: number;
  bytes: number;
  dueNowBytes: number;
};

export type BackfillResult = BackfillCounts & { dry: boolean; done: boolean; total: BackfillCounts };

const BACKFILL_COUNTS = ['runs', 'scheduled', 'dueNow', 'jobs', 'bytes', 'dueNowBytes'] as const;
const backfillZero = (): BackfillCounts => ({ runs: 0, scheduled: 0, dueNow: 0, jobs: 0, bytes: 0, dueNowBytes: 0 });

export function ensureBackfill(sql: SqlStorage) {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS prune_backfill (pass TEXT PRIMARY KEY, after TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0,
       ${BACKFILL_COUNTS.map((c) => `${c} INTEGER NOT NULL DEFAULT 0`).join(', ')}) WITHOUT ROWID`,
  );
}

/**
 * A backfill pass (a run's end, before `pruneVerdicts`): up to `most` of the account's proven runs past its cursor that
 * aren't scheduled yet, each the prune would take now (`eligibleRuns`, `onBoards`) put in prune_due at its proof time +
 * VERDICT_KEEP_MS (due at once where that's past), or now where no proof time is known. The cursor moves past every run
 * read, so each is asked once: one kept now (held, on a board...) is left as the prune would leave it.
 * Nothing with the dial off, in Hardcore or while the account is shut; at PRUNE_DRY, no prune_due written and what would
 * be scheduled and freed logged, its cursor apart. Null where there's nothing to do (done, or D1 didn't answer).
 */
export async function backfillPrune(sql: SqlStorage, env: Env, mode: Mode, shut: boolean, now: number, most = BACKFILL_PASS_MOST): Promise<BackfillResult | null> {
  if (mode === 'hardcore' || shut) return null;
  const dial = (await replayDials(env, now)).pruneVerdicts;
  if (dial <= PRUNE_OFF) return null;
  const dry = dial < PRUNE_APPLY;
  const pass = dry ? 'dry' : 'applied';
  ensureBackfill(sql);
  sql.exec('INSERT OR IGNORE INTO prune_backfill (pass) VALUES (?)', pass);
  const cursor = sql.exec<BackfillCounts & { after: string; done: number }>('SELECT * FROM prune_backfill WHERE pass = ?', pass).one();
  if (cursor.done) return null;
  const read = sql
    .exec<{ id: string }>(
      `SELECT r.id FROM runs r WHERE r.id > ? AND r.proof = 'proven' AND NOT EXISTS (SELECT 1 FROM prune_due d WHERE d.run = r.id) ORDER BY r.id LIMIT ?`,
      cursor.after,
      most,
    )
    .toArray()
    .map((r) => r.id);
  const counts = backfillZero();
  counts.runs = read.length;
  if (read.length) {
    const boards = await onBoards(env, eligibleRuns(sql, read));
    if (!boards) return null;
    // Read again after D1's answer (the object took other calls meanwhile), as the prune does.
    for (const run of eligibleRuns(sql, read).filter((id) => !boards.has(id))) {
      const at = sql
        .exec<{ at: number | null }>(
          "SELECT COALESCE((SELECT MAX(at) FROM act_proofs WHERE run = ?1 AND state = 'proven'), (SELECT MAX(done) FROM replay_jobs WHERE run = ?1 AND state = 'done')) AS at",
          run,
        )
        .one().at;
      const due = at === null ? now : at + VERDICT_KEEP_MS;
      const jobs = prunable(sql, run, now);
      const freed = jobs.reduce((n, j) => n + j.verdict.length - j.text.length, 0);
      counts.scheduled++;
      counts.jobs += jobs.length;
      counts.bytes += freed;
      if (due <= now) {
        counts.dueNow++;
        counts.dueNowBytes += freed;
      }
      if (!dry) sql.exec('INSERT OR IGNORE INTO prune_due (run, due) VALUES (?, ?)', run, due);
    }
  }
  const done = read.length < most;
  const after = read.length ? read[read.length - 1] : cursor.after;
  sql.exec(
    `UPDATE prune_backfill SET after = ?, done = ?, ${BACKFILL_COUNTS.map((c) => `${c} = ${c} + ?`).join(', ')} WHERE pass = ?`,
    after,
    done ? 1 : 0,
    ...BACKFILL_COUNTS.map((c) => counts[c]),
    pass,
  );
  const total = Object.fromEntries(BACKFILL_COUNTS.map((c) => [c, cursor[c] + counts[c]])) as BackfillCounts;
  const result: BackfillResult = { dry, ...counts, done, total };
  console.log(JSON.stringify({ pruneBackfill: dry ? 'dry' : 'applied', ...result }));
  return result;
}
