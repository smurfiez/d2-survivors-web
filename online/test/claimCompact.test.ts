// A proven run's item claims compacted, and a board run's verdict detail pruned, 30 days on once its logs are gone
// (HOR-9281, claimCompact.ts). What has to hold: every reader of claims answers as before. A hero's gear look-ups
// (logItems.ts claimsOf: the gear's holds, a refused run's taint, a place's gear origins) get the same runs and acts
// with the same proof; every reader of a claim's hash or rarity (the judge's `claims`, `madeByReplay`, `faultRefused`,
// a run's statistics) finds every row it can still read, as it was; Charsi's and the Forge's checks (faulted_items,
// refused_items) and the give-backs (refused_cuts, craft_takes) are untouched, and their runs kept whole.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { CLAIM_ROW_BYTES, compactable, compactRuns, fillCompact, KEPT_ROW_BYTES } from '../src/claimCompact.ts';
import { claimsOf } from '../src/logItems.ts';
import { readPacked } from '../src/packed.ts';
import { setDial } from '../src/replayCost.ts';
import { judge, type ReplayVerdict, type RunClaims } from '../src/replayJob.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { PRUNE_APPLY, PRUNE_DRY, pruneVerdicts, schedulePrune, VERDICT_KEEP_MS, verdictSummary } from '../src/verdictPrune.ts';
import { FakeStorage, testServer } from './fakes.ts';

const DAY = 24 * 3600_000;
const IDS = ['i1', 'i2', 'i3', 'i4'];

function object() {
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  return { sql, db: storage.db };
}

const heavy = (run: string) => ({
  v: 1,
  agreed: [1],
  parted: null,
  simulation: 'sim-1',
  reach: { level: 42 },
  judged: { kind: 'proven' },
  marks: Array.from({ length: 300 }, (_, i) => `pk1:${run}${i}`),
  items: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`i${i}`, [`h${i}`]])),
});

/** A proven, ended run whose logs went with its proof (archived 2), its replay done and applied, and its claims. */
function provenRun(sql: SqlStorage, id: string, at: number, claims: [string, number, string][], scheduled = true) {
  sql.exec(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, ranked, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, start_save, proof, archived)
     VALUES (?, 'sorceress', 'run', 'normal', NULL, 'b', '{}', 1, ?, 'ended', ?, 1, 2, '', 100, ?, 1, 0, 0, 0, 0, 0, '', 'proven', 2)`,
    id,
    at - 1000,
    at,
    at,
  );
  sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", id, at);
  sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, applied) VALUES (?, ?, 1, 0, 'sample', 1, 'done', 1, ?, ?, ?, ?)", `${id}:1`, id, at, at, JSON.stringify(heavy(id)), at);
  for (const [item, act, hash] of claims) sql.exec("INSERT INTO run_items (run, act, id, hash, rarity) VALUES (?, ?, ?, ?, 'rare')", id, act, item, hash);
  if (scheduled) schedulePrune(sql, 'softcore', id, at);
}

const onBoard = (s: ReturnType<typeof testServer>, id: string) =>
  s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, 'a1', 'p1', 'softcore', 3, 'sorceress', 1, 0, 100, 1, 'proven', 0, '{}', '{}')").run(id);

const verdictOf = (sql: SqlStorage, run: string) => readPacked(sql.exec<{ verdict: string }>('SELECT verdict FROM replay_jobs WHERE id = ?', `${run}:1`).one().verdict) as Record<string, unknown>;

/** Each id's claims as their readers use them: the distinct runs and acts, with the run's proof and gap. */
const asRead = (sql: SqlStorage) =>
  Object.fromEntries([...claimsOf(sql, IDS)].map(([id, list]): [string, string[]] => [id, [...new Set(list.map((c) => JSON.stringify(c)))].sort()]).sort(([a], [b]) => a.localeCompare(b)));

const rows = (sql: SqlStorage, q: string, ...args: SqlStorageValue[]) => sql.exec(q, ...args).toArray();

/**
 * An account with a run of every kind: two the compaction takes (`rFree` off the boards, `rBoard` on one) and one of
 * each it keeps, every one claiming the same few items, so a gear look-up crosses them all.
 */
function account(s: ReturnType<typeof testServer>, sql: SqlStorage) {
  const at = s.now;
  // The same id and act under two versions (its hash): two rows of run_items, one claim to every reader of claimsOf.
  provenRun(sql, 'rFree', at, [['i1', 1, 'h1'], ['i1', 1, 'h1b'], ['i2', 2, 'h2'], ['i4', 1, 'h4']]);
  provenRun(sql, 'rBoard', at, [['i1', 3, 'h1c'], ['i3', 1, 'h3']]);
  onBoard(s, 'rBoard');
  const kept = {
    // Its logs still here or in R2: a replay may still play it, and read its claims' hashes.
    rLogs: () => sql.exec("UPDATE runs SET archived = 1 WHERE id = 'rLogs'"),
    rHere: () => sql.exec("UPDATE runs SET archived = 0 WHERE id = 'rHere'"),
    // Not proven: refused (`madeByReplay`, `faultRefused` read its hashes), or never proven.
    rRefused: () => sql.exec("UPDATE runs SET proof = 'refused', hidden = 1, archived = 1 WHERE id = 'rRefused'"),
    rAccepted: () => sql.exec("UPDATE runs SET proof = 'accepted', archived = 1 WHERE id = 'rAccepted'"),
    // An errored job: a moderator's `replay-again` may ask it again.
    rErrored: () => sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, applied) VALUES ('rErrored:2', 'rErrored', 1, 1, 'tail', 1, 'error', 3, 1, 1)"),
    // Charsi's and the Forge's marks, and the give-backs.
    rFaulted: () => sql.exec("INSERT INTO faulted_items (id, run, why, at) VALUES ('i2', 'rFaulted', 'outside its rolls', 1)"),
    rRefusedItem: () => sql.exec("INSERT INTO refused_items (run, id, act, why, at) VALUES ('rRefusedItem', 'i2', 1, 'unmade', 1)"),
    rCut: () => sql.exec("INSERT INTO refused_cuts (run, id, act, base, made, want, state, at) VALUES ('rCut', 'i3', 1, 'essence', 2, 97, 'back-due', 1)"),
    rCraft: () => sql.exec("INSERT INTO craft_takes (run, cls, item, state, at) VALUES ('rCraft', 'sorceress', 'i4', 'back-due', 1)"),
    // An audit, a hold.
    rAudit: () => sql.exec("INSERT INTO player_audits (run, job, at) VALUES ('rAudit', 'rAudit:1', 1)"),
    rHeld: () => sql.exec("INSERT INTO replay_holds (run, job) VALUES ('rHeld', 'x:1')"),
  };
  for (const [id, mark] of Object.entries(kept)) {
    provenRun(sql, id, at, [['i1', 1, `${id}-h1`], ['i2', 2, `${id}-h2`], ['i3', 1, `${id}-h3`]]);
    mark();
  }
  return Object.keys(kept);
}

/** Everything a reader other than claimsOf reads, by run: what must be the same after a pass, row for row. */
const snapshot = (sql: SqlStorage, runs: string[]) => ({
  items: runs.map((run) => rows(sql, 'SELECT id, act, hash, rarity FROM items_all WHERE run = ? ORDER BY id, act, hash', run)),
  faulted: rows(sql, 'SELECT * FROM faulted_items ORDER BY id'),
  refused: rows(sql, 'SELECT * FROM refused_items ORDER BY run, id'),
  cuts: rows(sql, 'SELECT * FROM refused_cuts ORDER BY run, id'),
  takes: rows(sql, 'SELECT * FROM craft_takes ORDER BY run'),
  verdicts: runs.map((run) => verdictOf(sql, run)),
});

describe('compactRuns (HOR-9281)', () => {
  it('nothing with both dials off, in Hardcore, while the account is shut, or before the 30 days', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now, [['i1', 1, 'h1']]);
    const later = s.now + VERDICT_KEEP_MS;
    expect(await compactRuns(sql, s.env, 'softcore', false, later)).toBeNull();
    await setDial(s.env, 'pruneClaims', PRUNE_APPLY, s.now);
    await setDial(s.env, 'pruneBoards', PRUNE_APPLY, s.now);
    expect(await compactRuns(sql, s.env, 'hardcore', false, later)).toBeNull();
    expect(await compactRuns(sql, s.env, 'softcore', true, later)).toBeNull();
    expect(await compactRuns(sql, s.env, 'softcore', false, later - 1)).toBeNull();
    expect(rows(sql, 'SELECT COUNT(*) AS n FROM run_items')[0].n).toBe(1);
    expect(rows(sql, 'SELECT COUNT(*) AS n FROM claims_kept')[0].n).toBe(0);
  });

  it("compacts a proven run's claims once its logs are gone: every gear look-up, check and give-back reads as before", async () => {
    const s = testServer();
    const { sql } = object();
    const kept = account(s, sql);
    const before = asRead(sql);
    const still = snapshot(sql, kept);
    expect(compactable(sql, ['rFree', 'rBoard', ...kept])).toEqual(['rBoard', 'rFree']);
    await setDial(s.env, 'pruneClaims', PRUNE_APPLY, s.now);
    const later = s.now + VERDICT_KEEP_MS;
    const done = await compactRuns(sql, s.env, 'softcore', false, later);
    expect(done).toMatchObject({ claimsMode: 'applied', boardsMode: 'off', runs: kept.length + 2, compactable: 2, claims: 6, boardRuns: 1, jobs: 0, finished: 1 });
    expect(done!.claimBytes).toBe(6 * (CLAIM_ROW_BYTES - KEPT_ROW_BYTES));
    // The two runs' rows are their ids, runs and acts alone now (i1's two versions in one act one claim).
    expect(rows(sql, "SELECT run FROM run_items WHERE run IN ('rFree', 'rBoard')")).toEqual([]);
    expect(rows(sql, 'SELECT id, run, act FROM claims_kept ORDER BY run, id, act')).toEqual([
      { id: 'i1', run: 'rBoard', act: 3 },
      { id: 'i3', run: 'rBoard', act: 1 },
      { id: 'i1', run: 'rFree', act: 1 },
      { id: 'i2', run: 'rFree', act: 2 },
      { id: 'i4', run: 'rFree', act: 1 },
    ]);
    // The gear's holds, a refused run's taint and a place's gear origins: the same runs, acts, proof and gaps.
    expect(asRead(sql)).toEqual(before);
    // The judge's claims, `madeByReplay`, `faultRefused`, the statistics, Charsi's and the Forge's checks, the
    // give-backs and every kept run's verdicts: row for row as they were.
    expect(snapshot(sql, kept)).toEqual(still);
    // The board run is asked again for its verdicts (`prune-boards` off); the other is done with.
    expect(rows(sql, 'SELECT run, due FROM compact_due WHERE run IN (?, ?) ORDER BY run', 'rBoard', 'rFree')).toEqual([{ run: 'rBoard', due: later + VERDICT_KEEP_MS }]);
    // Each kept run asked again 30 days on, its claims as they were.
    expect(rows(sql, 'SELECT COUNT(*) AS n FROM compact_due WHERE due = ?', later + VERDICT_KEEP_MS)[0].n).toBe(kept.length + 1);
    // Nothing due now: nothing more.
    expect(await compactRuns(sql, s.env, 'softcore', false, later)).toBeNull();
  });

  it("a dry run writes nothing and says what would go; the verdicts of a run off the boards are verdictPrune.ts's alone", async () => {
    const s = testServer();
    const { sql } = object();
    const kept = account(s, sql);
    const items = rows(sql, 'SELECT * FROM run_items ORDER BY run, id, hash');
    const due = rows(sql, 'SELECT * FROM compact_due ORDER BY run');
    await setDial(s.env, 'pruneClaims', PRUNE_DRY, s.now);
    await setDial(s.env, 'pruneBoards', PRUNE_DRY, s.now);
    const later = s.now + VERDICT_KEEP_MS;
    const dry = await compactRuns(sql, s.env, 'softcore', false, later);
    expect(dry).toMatchObject({ claimsMode: 'dry', boardsMode: 'dry', runs: kept.length + 2, compactable: 2, claims: 6, boardRuns: 1, jobs: 1, finished: 0 });
    expect(dry!.bytes).toBeGreaterThan(4000);
    expect(rows(sql, 'SELECT * FROM run_items ORDER BY run, id, hash')).toEqual(items);
    expect(rows(sql, 'SELECT * FROM compact_due ORDER BY run')).toEqual(due);
    expect(rows(sql, 'SELECT COUNT(*) AS n FROM claims_kept')[0].n).toBe(0);
    expect(verdictOf(sql, 'rBoard')).toEqual(heavy('rBoard'));
    // Applied: the board run's verdict loses its detail as verdictPrune.ts's do; the run off the boards keeps its own.
    await setDial(s.env, 'pruneClaims', PRUNE_APPLY, s.now);
    await setDial(s.env, 'pruneBoards', PRUNE_APPLY, s.now);
    expect(await compactRuns(sql, s.env, 'softcore', false, later)).toMatchObject({ claims: 6, jobs: 1, bytes: dry!.bytes, finished: 2 });
    const { marks: _m, items: _i, ...rest } = heavy('rBoard');
    expect(verdictOf(sql, 'rBoard')).toEqual({ ...rest, pruned: later });
    expect(verdictOf(sql, 'rFree')).toEqual(heavy('rFree'));
    for (const id of kept) expect(verdictOf(sql, id)).toEqual(heavy(id));
    expect(rows(sql, "SELECT run FROM compact_due WHERE run IN ('rFree', 'rBoard')")).toEqual([]);
    // verdictPrune.ts takes the run off the boards as before, and keeps the board run (its verdict pruned above).
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    await pruneVerdicts(sql, s.env, 'softcore', false, later);
    expect(verdictOf(sql, 'rFree')).not.toHaveProperty('items');
    expect(rows(sql, "SELECT run FROM prune_due WHERE run = 'rBoard'")).toEqual([{ run: 'rBoard' }]);
  });

  it("prunes a board run's verdicts with prune-boards alone, its claims kept till prune-claims; never one whose logs are still here", async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'rBoard', s.now, [['i1', 1, 'h1']]);
    provenRun(sql, 'rBoardLogs', s.now, [['i1', 2, 'h2']]);
    sql.exec("UPDATE runs SET archived = 1 WHERE id = 'rBoardLogs'");
    onBoard(s, 'rBoard');
    onBoard(s, 'rBoardLogs');
    await setDial(s.env, 'pruneBoards', PRUNE_APPLY, s.now);
    const later = s.now + VERDICT_KEEP_MS;
    expect(await compactRuns(sql, s.env, 'softcore', false, later)).toMatchObject({ claimsMode: 'off', compactable: 1, boardRuns: 1, jobs: 1, claims: 0, finished: 0 });
    expect(verdictOf(sql, 'rBoard')).not.toHaveProperty('marks');
    expect(verdictOf(sql, 'rBoardLogs')).toEqual(heavy('rBoardLogs'));
    expect(rows(sql, 'SELECT run FROM run_items ORDER BY run')).toEqual([{ run: 'rBoard' }, { run: 'rBoardLogs' }]);
    // A summary is no verdict to judge by (verdictPrune.test.ts): why only a run no replay can play again loses it.
    const claims = { gold: 0, xp: 0, items: [{ id: 'i1', hash: 'h1', act: 1 }], marks: [] } as unknown as RunClaims;
    expect(() => judge(verdictSummary(heavy('rBoard'), 1) as unknown as ReplayVerdict, claims)).toThrow();
  });

  it('keeps every run where D1 does not answer, for the next pass', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now, [['i1', 1, 'h1']]);
    await setDial(s.env, 'pruneClaims', PRUNE_APPLY, s.now);
    const real = s.env.DB.prepare.bind(s.env.DB);
    const broken = { ...s.env, DB: { ...s.env.DB, prepare: (q: string) => (q.includes('board_runs') ? ({ bind: () => ({ all: () => Promise.reject(new Error('down')) }) } as unknown as D1PreparedStatement) : real(q)) } as D1Database };
    expect(await compactRuns(sql, broken, 'softcore', false, s.now + VERDICT_KEEP_MS)).toBeNull();
    expect(rows(sql, 'SELECT COUNT(*) AS n FROM run_items')[0].n).toBe(1);
    expect(rows(sql, 'SELECT due FROM compact_due')).toEqual([{ due: s.now + VERDICT_KEEP_MS }]);
  });
});

describe('fillCompact (HOR-9281): the runs proven before it came', () => {
  it('schedules every proven run once, at its proof + 30 days (now where none is known), the runs scheduled since as they are', async () => {
    const s = testServer();
    const { sql } = object();
    const old = s.now - 40 * DAY;
    const recent = s.now - 10 * DAY;
    provenRun(sql, 'rOld', old, [['i1', 1, 'h1']], false);
    provenRun(sql, 'rRecent', recent, [['i2', 1, 'h2']], false);
    provenRun(sql, 'rNoTime', old, [['i3', 1, 'h3']], false);
    sql.exec("DELETE FROM act_proofs WHERE run = 'rNoTime'");
    sql.exec("UPDATE replay_jobs SET done = NULL WHERE run = 'rNoTime'");
    provenRun(sql, 'rPending', old, [['i4', 1, 'h4']], false);
    sql.exec("UPDATE runs SET proof = NULL WHERE id = 'rPending'");
    provenRun(sql, 'rNew', s.now - DAY, [['i4', 2, 'h5']]);
    // Nothing with the dials off; Hardcore never.
    expect(await compactRuns(sql, s.env, 'softcore', false, s.now)).toBeNull();
    await setDial(s.env, 'pruneClaims', PRUNE_APPLY, s.now);
    expect(await compactRuns(sql, s.env, 'hardcore', false, s.now)).toBeNull();
    expect(rows(sql, 'SELECT run FROM compact_due')).toEqual([{ run: 'rNew' }]);
    // The first pass fills it, then compacts the two due at once.
    expect(await compactRuns(sql, s.env, 'softcore', false, s.now)).toMatchObject({ runs: 2, compactable: 2, claims: 2, finished: 2 });
    expect(rows(sql, 'SELECT run, due FROM compact_due ORDER BY run')).toEqual([
      { run: 'rNew', due: s.now - DAY + VERDICT_KEEP_MS },
      { run: 'rRecent', due: recent + VERDICT_KEEP_MS },
    ]);
    expect(rows(sql, 'SELECT run FROM run_items ORDER BY run')).toEqual([{ run: 'rNew' }, { run: 'rPending' }, { run: 'rRecent' }]);
    // Once an object.
    expect(fillCompact(sql, s.now)).toBe(0);
  });
});
