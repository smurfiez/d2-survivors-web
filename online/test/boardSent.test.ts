// A run's board row is written to D1 only when something it writes changed (HOR-8536, boardRows.ts publishRun
// `board_sent`): a row exactly as last written isn't written again, while any change to its proof, hidden, place or
// record is; a row taken off and put back (a reset undone), a moderator's repair (`force`) and two writes that crossed
// are always written.
import { describe, expect, it } from 'vitest';
import { applyReset, undoReset } from '../src/boardReset.ts';
import { publishRun, ensureBoardTables, type BoardHost } from '../src/boardRows.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureChainTables } from '../src/chain.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

const T0 = Date.UTC(2026, 10, 10);
const DAY = 86_400_000;
const ID = 'aEEEEEEEEEEEE';
const RUN = 'r0000000000000120';

function objectOf() {
  const s = testServer();
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nEEEEE', T0, 'active');
  // Each write of board_runs D1 is asked for, counted.
  const writes: string[] = [];
  const slow = { ms: 0 };
  const prepare = s.env.DB.prepare.bind(s.env.DB);
  (s.env.DB as { prepare: (q: string) => D1PreparedStatement }).prepare = (q: string) => {
    if (!/^\s*(INSERT INTO board_runs \(|DELETE FROM board_runs WHERE id)/.test(q)) return prepare(q);
    writes.push(q.trim().split(/\s+/)[0]);
    // D1 answers later than the object goes on (`slow`), so two writes can cross.
    const statement = prepare(q);
    const bind = statement.bind.bind(statement);
    statement.bind = (...v: unknown[]) => {
      const bound = bind(...v);
      const run = bound.run.bind(bound);
      bound.run = async () => {
        if (slow.ms) await new Promise((done) => setTimeout(done, slow.ms));
        return run();
      };
      return bound;
    };
    return statement;
  };
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  const host: BoardHost = { sql, env: s.env, account: { id: ID, created: T0 }, mode: 'softcore', load: () => ({ save: {} as never }) };
  sql.exec(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
     VALUES (?, 'paladin', 'terror', 'hell', 120, 'dev', 'd', 1, ?, 'ended', ?, 'won', 1, NULL, 1, 'c', 900, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', 'checking', 0)`,
    RUN,
    T0 + DAY - 3_600_000,
    T0 + DAY,
    T0 + DAY,
  );
  const record = (time: number) => JSON.stringify({ v: 1, hero: { class: 'paladin', level: 90, xp: 1000, glow: false, skills: [] }, continued: false, board: { kind: 'tier', tier: 120 }, time });
  sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, ?)', RUN, record(300), T0 + DAY);
  const row = () => s.db.prepare('SELECT proof, hidden, time FROM board_runs WHERE id = ?').get(RUN) as { proof: string; hidden: number; time: number } | undefined;
  return { s, host, sql, writes, row, record, slow };
}

describe("a run's board row written only when it changed", () => {
  it('skips a row as last written, and writes each change of proof, hidden and place', async () => {
    const { host, sql, writes, row, record } = objectOf();
    await publishRun(host, RUN, T0 + DAY);
    expect(writes).toEqual(['INSERT']);
    expect(row()).toEqual({ proof: 'checking', hidden: 0, time: 300 });
    await publishRun(host, RUN, T0 + DAY + 1000);
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(writes).toEqual(['INSERT']);
    sql.exec("UPDATE runs SET proof = 'refused', hidden = 1 WHERE id = ?", RUN);
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(row()).toEqual({ proof: 'refused', hidden: 1, time: 300 });
    sql.exec("UPDATE runs SET proof = 'checking', hidden = 0 WHERE id = ?", RUN);
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(row()).toEqual({ proof: 'checking', hidden: 0, time: 300 });
    sql.exec('UPDATE run_records SET record = ? WHERE run = ?', record(290), RUN);
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(row()).toEqual({ proof: 'checking', hidden: 0, time: 290 });
    // Its account hidden as the object holds it (HOR-8434): hidden on its board.
    host.state = () => 'hidden';
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(row()?.hidden).toBe(1);
    expect(writes).toEqual(['INSERT', 'INSERT', 'INSERT', 'INSERT', 'INSERT']);
    await publishRun(host, RUN, T0 + 2 * DAY);
    expect(writes.length).toBe(5);
  });

  it('writes a row a reset took off and its undoing put back, and a moderator repair whatever D1 holds', async () => {
    const { s, host, writes, row } = objectOf();
    await publishRun(host, RUN, T0 + DAY);
    await applyReset(s.env, 100, T0 + 3 * DAY, { actor: 'test', reason: 'reset' });
    expect(row()).toBeUndefined();
    await publishRun(host, RUN, T0 + 4 * DAY);
    expect(writes).toEqual(['INSERT', 'DELETE']);
    await undoReset(s.env, T0 + 3 * DAY, T0 + 5 * DAY, { actor: 'test', reason: 'undo' });
    await publishRun(host, RUN, T0 + 5 * DAY);
    // The undo deletes the row it puts back first (boardReset.ts: never REPLACE, past the counts' delete trigger).
    expect(writes).toEqual(['INSERT', 'DELETE', 'DELETE', 'INSERT', 'INSERT']);
    expect(row()?.proof).toBe('checking');
    // D1 drifted from the object (by hand): the repair writes it again.
    s.db.prepare("UPDATE board_runs SET proof = 'proven' WHERE id = ?").run(RUN);
    await publishRun(host, RUN, T0 + 5 * DAY);
    expect(row()?.proof).toBe('proven');
    await publishRun(host, RUN, T0 + 5 * DAY, true);
    expect(row()?.proof).toBe('checking');
  });

  it('forgets the row where two writes of it crossed, and writes the next', async () => {
    const { host, sql, writes, slow } = objectOf();
    slow.ms = 20;
    const a = publishRun(host, RUN, T0 + DAY);
    sql.exec("UPDATE runs SET proof = 'refused' WHERE id = ?", RUN);
    const b = publishRun(host, RUN, T0 + DAY);
    await Promise.all([a, b]);
    expect(writes).toEqual(['INSERT', 'INSERT']);
    expect(sql.exec('SELECT hash FROM board_sent WHERE run = ?', RUN).toArray()).toEqual([]);
    slow.ms = 0;
    await publishRun(host, RUN, T0 + DAY);
    expect(writes).toEqual(['INSERT', 'INSERT', 'INSERT']);
    await publishRun(host, RUN, T0 + DAY);
    expect(writes.length).toBe(3);
  });

  it('never remembers a write D1 refused', async () => {
    const { s, host, sql, writes } = objectOf();
    const prepare = s.env.DB.prepare;
    (s.env.DB as { prepare: unknown }).prepare = (q: string) => {
      if (q.trim().startsWith('INSERT INTO board_runs')) throw new Error('D1 down');
      return prepare(q);
    };
    await expect(publishRun(host, RUN, T0 + DAY)).rejects.toThrow('D1 down');
    expect(sql.exec('SELECT hash FROM board_sent').toArray()).toEqual([]);
    (s.env.DB as { prepare: unknown }).prepare = prepare;
    await publishRun(host, RUN, T0 + DAY);
    // The refused one never reached the counter (thrown before it): the one after is written.
    expect(writes).toEqual(['INSERT']);
    expect(sql.exec('SELECT COUNT(*) AS n FROM board_sent').one().n).toBe(1);
  });
});
