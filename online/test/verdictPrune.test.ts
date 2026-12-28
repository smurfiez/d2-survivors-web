// A proven run's verdict detail pruned 30 days on (HOR-9281, verdictPrune.ts): only what nothing reads goes, only where
// nothing keeps it, and never a run on a board.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { readPacked } from '../src/packed.ts';
import { setDial } from '../src/replayCost.ts';
import { judge, type ReplayVerdict, type RunClaims } from '../src/replayJob.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { backfillPrune, PRUNE_APPLY, PRUNE_DRY, pruneVerdicts, schedulePrune, VERDICT_KEEP_MS, verdictSummary } from '../src/verdictPrune.ts';
import { FakeStorage, testServer } from './fakes.ts';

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

function provenRun(sql: SqlStorage, id: string, at: number, kind = 'run', scheduled = true) {
  sql.exec(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, ranked, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, start_save, proof)
     VALUES (?, 'sorceress', ?, 'normal', NULL, 'b', '{}', 1, ?, 'ended', ?, 1, 2, '', 100, ?, 1, 0, 0, 0, 0, 0, 's', 'proven')`,
    id,
    kind,
    at - 1000,
    at,
    at,
  );
  sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", id, at);
  sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, applied) VALUES (?, ?, 1, 0, 'sample', 1, 'done', 1, ?, ?, ?, ?)", `${id}:1`, id, at, at, JSON.stringify(heavy(id)), at);
  if (scheduled) schedulePrune(sql, 'softcore', id, at);
}

const verdictOf = (sql: SqlStorage, run: string) => readPacked(sql.exec<{ verdict: string }>('SELECT verdict FROM replay_jobs WHERE id = ?', `${run}:1`).one().verdict) as Record<string, unknown>;

describe('verdictSummary', () => {
  it('drops marks and items alone, keeps every other field in order, and is null with nothing to drop', () => {
    const v = heavy('r1');
    const s = verdictSummary(v, 5)!;
    expect(Object.keys(s)).toEqual(['v', 'agreed', 'parted', 'simulation', 'reach', 'judged', 'pruned']);
    expect(s).toMatchObject({ reach: { level: 42 }, judged: { kind: 'proven' }, pruned: 5 });
    expect(verdictSummary(s, 6)).toBeNull();
    expect(verdictSummary(null, 6)).toBeNull();
  });

  it('a summary is no verdict to judge by: why only followed-up, proven runs are pruned', () => {
    // The judge reads items and marks as a verdict is applied; a proven run's never is again (its logs gone with its
    // proof, followVerdict done once `applied`), so a summary is never judged. This pins that it can't be.
    const v = { ...heavy('r1'), ticks: 100, gold: 0, xp: 0, place: null } as unknown as ReplayVerdict;
    const claims = { gold: 0, xp: 0, items: [{ id: 'i1', hash: 'h1', act: 1 }], marks: ['pk1:r10'] } as unknown as RunClaims;
    expect(judge(v, claims).kind).not.toBe('refused');
    expect(() => judge(verdictSummary(v, 1) as unknown as ReplayVerdict, claims)).toThrow();
  });
});

describe('pruneVerdicts (HOR-9281)', () => {
  it('nothing while the dial is off, before the 30 days, in Hardcore or while the account is shut', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now);
    expect(await pruneVerdicts(sql, s.env, 'softcore', false, s.now + VERDICT_KEEP_MS)).toBeNull();
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    expect(await pruneVerdicts(sql, s.env, 'softcore', false, s.now + VERDICT_KEEP_MS - 1)).toBeNull();
    expect(await pruneVerdicts(sql, s.env, 'hardcore', false, s.now + VERDICT_KEEP_MS)).toBeNull();
    expect(await pruneVerdicts(sql, s.env, 'softcore', true, s.now + VERDICT_KEEP_MS)).toBeNull();
    expect(verdictOf(sql, 'r1')).toEqual(heavy('r1'));
    // Hardcore schedules nothing.
    schedulePrune(sql, 'hardcore', 'rH', s.now);
    expect(sql.exec("SELECT COUNT(*) AS n FROM prune_due WHERE run = 'rH'").one().n).toBe(0);
  });

  it('a dry run writes nothing and says what would go; applied, the detail goes and the rest stays', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now);
    provenRun(sql, 'r2', s.now);
    const later = s.now + VERDICT_KEEP_MS;
    await setDial(s.env, 'pruneVerdicts', PRUNE_DRY, s.now);
    const dry = await pruneVerdicts(sql, s.env, 'softcore', false, later);
    expect(dry).toMatchObject({ dry: true, runs: 2, pruned: 2, kept: 0, jobs: 2 });
    expect(dry!.bytes).toBeGreaterThan(2 * 4000);
    expect(verdictOf(sql, 'r1')).toEqual(heavy('r1'));
    expect(sql.exec('SELECT COUNT(*) AS n FROM prune_due').one().n).toBe(2);
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    const done = await pruneVerdicts(sql, s.env, 'softcore', false, later);
    expect(done).toMatchObject({ dry: false, pruned: 2, jobs: 2, bytes: dry!.bytes });
    const { marks: _m, items: _i, ...rest } = heavy('r1');
    expect(verdictOf(sql, 'r1')).toEqual({ ...rest, pruned: later });
    expect(sql.exec('SELECT COUNT(*) AS n FROM prune_due').one().n).toBe(0);
    // Nothing due: nothing more.
    expect(await pruneVerdicts(sql, s.env, 'softcore', false, later)).toBeNull();
  });

  it('keeps a run on any board, held, refused, audited or with a job open, and asks it again 30 days on', async () => {
    const s = testServer();
    const { sql } = object();
    const kept = ['rBoard', 'rReset', 'rSiege', 'rHeld', 'rAudit', 'rOpen', 'rRefusedAct', 'rHidden', 'rLocked', 'rSoft', 'rUnapplied'];
    for (const id of [...kept, 'rFree']) provenRun(sql, id, s.now);
    const row = (table: string, id: string) =>
      s.db.prepare(`INSERT INTO ${table} (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record${table === 'board_runs_reset' ? ', reset_at, logs_gone' : ''}) VALUES (?, 'a1', 'p1', 'softcore', 3, 'sorceress', 1, 0, 100, 1, 'proven', 0, '{}', '{}'${table === 'board_runs_reset' ? ', 1, 0' : ''})`).run(id);
    row('board_runs', 'rBoard');
    row('board_runs_reset', 'rReset');
    s.db.prepare("INSERT INTO siege_runs (id, account, player, mode, class, tier, kills, time, level, ended, proof, hidden, infernal) VALUES ('rSiege', 'a1', 'p1', 'softcore', 'sorceress', 1, 1, 1, 1, 1, 'proven', 0, 0)").run();
    sql.exec("INSERT INTO replay_holds (run, job) VALUES ('rHeld', 'x:1')");
    sql.exec("INSERT INTO player_audits (run, job, at) VALUES ('rAudit', 'rAudit:1', 1)");
    sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES ('rOpen:2', 'rOpen', 1, 1, 'tail', 1, 'queued', 0, 1)");
    sql.exec("UPDATE act_proofs SET state = 'refused' WHERE run = 'rRefusedAct'");
    sql.exec("UPDATE runs SET hidden = 1 WHERE id = 'rHidden'");
    sql.exec("UPDATE runs SET locked = 1 WHERE id = 'rLocked'");
    sql.exec("INSERT INTO chain_soft (run, pass, why, at) VALUES ('rSoft', 1, 'soft', 1)");
    sql.exec("UPDATE replay_jobs SET applied = 0 WHERE run = 'rUnapplied'");
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    const later = s.now + VERDICT_KEEP_MS;
    expect(await pruneVerdicts(sql, s.env, 'softcore', false, later)).toMatchObject({ runs: kept.length + 1, pruned: 1, kept: kept.length });
    expect(verdictOf(sql, 'rFree')).not.toHaveProperty('marks');
    for (const id of kept) expect(verdictOf(sql, id)).toEqual(heavy(id));
    expect(sql.exec('SELECT MIN(due) AS d FROM prune_due').one().d).toBe(later + VERDICT_KEEP_MS);
  });

  it('keeps every run where D1 does not answer, for the next pass', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now);
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    const broken = { ...s.env, DB: { ...s.env.DB, prepare: () => ({ bind: () => ({ all: () => Promise.reject(new Error('down')) }) }) } } as unknown as typeof s.env;
    // The dials are read from D1 too: read them first, then break the boards' read alone.
    const real = s.env.DB.prepare.bind(s.env.DB);
    (broken as { DB: D1Database }).DB = { ...s.env.DB, prepare: (q: string) => (q.includes('board_runs') ? ({ bind: () => ({ all: () => Promise.reject(new Error('down')) }) } as unknown as D1PreparedStatement) : real(q)) } as D1Database;
    expect(await pruneVerdicts(sql, broken, 'softcore', false, s.now + VERDICT_KEEP_MS)).toBeNull();
    expect(verdictOf(sql, 'r1')).toEqual(heavy('r1'));
    expect(sql.exec('SELECT due FROM prune_due').one().due).toBe(s.now + VERDICT_KEEP_MS);
  });
});

describe('backfillPrune (HOR-9281): the runs proven before the prune came', () => {
  const DAY = 24 * 3600_000;
  const dues = (sql: SqlStorage) => Object.fromEntries(sql.exec<{ run: string; due: number }>('SELECT run, due FROM prune_due ORDER BY run').toArray().map((r) => [r.run, r.due]));

  it('schedules an old proven off-board run at its proof + 30 days, never one on a board, held or in Hardcore; a second pass changes nothing', async () => {
    const s = testServer();
    const { sql } = object();
    const old = s.now - 40 * DAY;
    const recent = s.now - 10 * DAY;
    for (const id of ['rOld', 'rBoard', 'rHeld']) provenRun(sql, id, old, 'run', false);
    provenRun(sql, 'rRecent', recent, 'run', false);
    // Proven with no proof time known (no act proof, no replay done): due at once.
    provenRun(sql, 'rNoTime', old, 'run', false);
    sql.exec("DELETE FROM act_proofs WHERE run = 'rNoTime'");
    sql.exec("UPDATE replay_jobs SET done = NULL WHERE run = 'rNoTime'");
    // Proven since 20261209.1: scheduled already, its due kept.
    provenRun(sql, 'rNew', s.now - DAY);
    // Not proven: never.
    provenRun(sql, 'rPending', old, 'run', false);
    sql.exec("UPDATE runs SET proof = 'pending' WHERE id = 'rPending'");
    s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES ('rBoard', 'a1', 'p1', 'softcore', 3, 'sorceress', 1, 0, 100, 1, 'proven', 0, '{}', '{}')").run();
    sql.exec("INSERT INTO replay_holds (run, job) VALUES ('rHeld', 'x:1')");
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    // Hardcore: nothing read, nothing written.
    expect(await backfillPrune(sql, s.env, 'hardcore', false, s.now)).toBeNull();
    expect(Object.keys(dues(sql))).toEqual(['rNew']);
    const first = await backfillPrune(sql, s.env, 'softcore', false, s.now);
    expect(first).toMatchObject({ dry: false, runs: 5, scheduled: 3, dueNow: 2, jobs: 3, done: true });
    expect(dues(sql)).toEqual({ rNew: s.now - DAY + VERDICT_KEEP_MS, rNoTime: s.now, rOld: old + VERDICT_KEEP_MS, rRecent: recent + VERDICT_KEEP_MS });
    const before = sql.exec('SELECT * FROM prune_due ORDER BY run').toArray();
    expect(await backfillPrune(sql, s.env, 'softcore', false, s.now + DAY)).toBeNull();
    expect(sql.exec('SELECT * FROM prune_due ORDER BY run').toArray()).toEqual(before);
    // The prune then takes the old ones at once, and the board's and the held run's verdicts stay whole.
    expect(await pruneVerdicts(sql, s.env, 'softcore', false, s.now)).toMatchObject({ runs: 2, pruned: 2 });
    expect(verdictOf(sql, 'rOld')).not.toHaveProperty('marks');
    for (const id of ['rBoard', 'rHeld', 'rRecent']) expect(verdictOf(sql, id)).toEqual(heavy(id));
  });

  it('a dry run writes no prune_due and says what would be scheduled and freed; a share at a time, by its own cursor', async () => {
    const s = testServer();
    const { sql } = object();
    const old = s.now - 40 * DAY;
    for (let i = 0; i < 5; i++) provenRun(sql, `r${i}`, old, 'run', false);
    expect(await backfillPrune(sql, s.env, 'softcore', false, s.now)).toBeNull();
    await setDial(s.env, 'pruneVerdicts', PRUNE_DRY, s.now);
    const a = await backfillPrune(sql, s.env, 'softcore', false, s.now, 3);
    expect(a).toMatchObject({ dry: true, runs: 3, scheduled: 3, dueNow: 3, done: false });
    expect(a!.bytes).toBeGreaterThan(3 * 4000);
    expect(a!.dueNowBytes).toBe(a!.bytes);
    const b = await backfillPrune(sql, s.env, 'softcore', false, s.now, 3);
    expect(b).toMatchObject({ runs: 2, scheduled: 2, done: true, total: { runs: 5, scheduled: 5, bytes: a!.bytes + b!.bytes } });
    expect(await backfillPrune(sql, s.env, 'softcore', false, s.now, 3)).toBeNull();
    expect(sql.exec('SELECT COUNT(*) AS n FROM prune_due').one().n).toBe(0);
    for (let i = 0; i < 5; i++) expect(verdictOf(sql, `r${i}`)).toEqual(heavy(`r${i}`));
    // Applied, the backfill starts again from the first run: the dry run's cursor is its own.
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    expect(await backfillPrune(sql, s.env, 'softcore', false, s.now)).toMatchObject({ dry: false, scheduled: 5, bytes: a!.bytes + b!.bytes, done: true });
    expect(sql.exec('SELECT COUNT(*) AS n FROM prune_due').one().n).toBe(5);
  });

  it('leaves its cursor where it was when D1 does not answer', async () => {
    const s = testServer();
    const { sql } = object();
    provenRun(sql, 'r1', s.now - 40 * DAY, 'run', false);
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    const real = s.env.DB.prepare.bind(s.env.DB);
    const broken = { ...s.env, DB: { ...s.env.DB, prepare: (q: string) => (q.includes('board_runs') ? ({ bind: () => ({ all: () => Promise.reject(new Error('down')) }) } as unknown as D1PreparedStatement) : real(q)) } as D1Database };
    expect(await backfillPrune(sql, broken, 'softcore', false, s.now)).toBeNull();
    expect(sql.exec('SELECT COUNT(*) AS n FROM prune_due').one().n).toBe(0);
    expect(await backfillPrune(sql, s.env, 'softcore', false, s.now)).toMatchObject({ scheduled: 1, done: true });
  });
});
