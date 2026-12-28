// A proof or a settle settles what follows it a few places a call (HOR-8839, replays.ts followUpDue). On 30 Nov one
// verdict that proved a run settled the account's whole proven chain behind it in the same call: 69 places proven and
// ~330 board rows written to D1 one after another, each one's logs deleted in R2, 10-30 s while the account's every
// call and the queue's batch waited. Now a call settles FOLLOW_STEPS_MOST of them, oldest first, and the account's next
// calls and its alarm the rest, to the same end: every place proven and its row written, every gapped row written again.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables, NO_ROW, publishRun, type BoardHost } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { ensureReplayTables, FOLLOW_AGAIN_MS, FOLLOW_STEPS_MOST, Replays } from '../src/replays.ts';
import { JOB_VERSION, type ReplayVerdict } from '../src/replayJob.ts';
import { ensureRunTables } from '../src/runs.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

const T0 = Date.UTC(2026, 10, 10);
const ID = 'aFFFFFFFFFFFF';
const MODE = 'softcore';

/** An account object's storage with its run of a Normal act (`gap`, being checked) and `places` clears after it. */
function account(opts: { places: number; gapped: number; held: number; d1Ms?: number }) {
  const s = testServer({ REPLAY_SAMPLE: 'none' });
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nFFFFF', T0, 'active');
  // Each statement D1 is asked, counted; each answered `d1Ms` later, as shard 0 answers another shard's.
  const d1 = { n: 0, rows: 0 };
  const prepare = s.env.DB.prepare.bind(s.env.DB);
  (s.env.DB as { prepare: (q: string) => D1PreparedStatement }).prepare = (q: string) => {
    const statement = prepare(q);
    const bind = statement.bind.bind(statement);
    statement.bind = (...v: unknown[]) => {
      const bound = bind(...v);
      for (const k of ['run', 'all', 'first'] as const) {
        const f = (bound[k] as (...a: unknown[]) => Promise<unknown>).bind(bound);
        (bound as unknown as Record<string, unknown>)[k] = async (...a: unknown[]) => {
          d1.n++;
          if (/^\s*(INSERT INTO board_runs \(|DELETE FROM board_runs WHERE id)/.test(q)) d1.rows++;
          if (opts.d1Ms) await new Promise((done) => setTimeout(done, opts.d1Ms));
          return f(...a);
        };
      }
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
  const insert = (id: string, started: number, tier: number | null, reason: string, proof: string) =>
    sql.exec(
      `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
       VALUES (?, 'paladin', ?, 'hell', ?, 'dev', 'd', 1, ?, 'ended', ?, ?, 1, NULL, 1, 'c', 900, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', ?, 0)`,
      id, tier === null ? 'run' : 'terror', tier, started, started + 60_000, reason, started + 60_000, proof,
    );
  const record = JSON.stringify({ v: 1, hero: { class: 'paladin', level: 90, xp: 1000, glow: false, skills: [] }, continued: false, board: { kind: 'tier', tier: 120 }, time: 300 });
  const clear = (id: string, started: number, proof: string) => {
    insert(id, started, 120, 'won', proof);
    sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", id, started + 60_000);
    sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, ?)', id, record, started + 60_000);
  };
  // The oldest run, unproven: every later place waits on it (HOR-7772).
  const gap = 'r0000000000000000';
  insert(gap, T0, null, 'quit', 'checking');
  const job = `${ID}:${MODE}:${gap}:1`;
  sql.exec(
    "INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES (?, ?, 1, 0, 'chain', 400, 'error', 3, ?)",
    job, gap, T0,
  );
  const ids = { places: [] as string[], gapped: [] as string[], held: [] as string[] };
  let at = T0 + 3_600_000;
  for (let i = 0; i < opts.places; i++, at += 600_000) {
    const id = `rp${String(i).padStart(15, '0')}`;
    clear(id, at, 'checking');
    sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', id, at);
    ids.places.push(id);
  }
  for (let i = 0; i < opts.gapped; i++, at += 600_000) {
    const id = `rg${String(i).padStart(15, '0')}`;
    clear(id, at, 'proven');
    sql.exec('INSERT INTO gapped_rows (run) VALUES (?)', id);
    ids.gapped.push(id);
  }
  // Places waiting on its job alone (a gear's act, HOR-7467), on no chain.
  for (let i = 0; i < opts.held; i++, at += 600_000) {
    const id = `rh${String(i).padStart(15, '0')}`;
    clear(id, at, 'checking');
    sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, ?, 'item')", id, job);
    ids.held.push(id);
  }
  const alarm = { at: null as number | null };
  const host = () => ({
    sql,
    env: s.env,
    account: { id: ID, created: T0 },
    mode: MODE as 'softcore',
    load: () => ({ version: 1, save: {} as never }),
    write: () => undefined,
    retryAt: (when: number) => {
      if (alarm.at === null || when < alarm.at) alarm.at = when;
    },
  });
  const proofs = (list: string[]) => list.map((id) => sql.exec<{ proof: string }>('SELECT proof FROM runs WHERE id = ?', id).one().proof);
  const board = (list: string[]) => list.map((id) => (s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(id) as { proof: string } | undefined)?.proof);
  return { s, sql, storage, d1, gap, ids, alarm, host, proofs, board };
}

/** Each call: a new Replays as the account object makes one a call, its D1 statements and rows, its wall time. */
async function call<T>(a: ReturnType<typeof account>, work: (r: Replays) => Promise<T>) {
  const before = { n: a.d1.n, rows: a.d1.rows };
  let statements = 0;
  FakeStorage.listen = (storage) => {
    if (storage === a.storage) statements++;
  };
  const began = performance.now();
  try {
    const out = await work(new Replays(a.host()));
    return { out, d1: a.d1.n - before.n, rows: a.d1.rows - before.rows, statements, ms: performance.now() - began };
  } finally {
    FakeStorage.listen = null;
  }
}

describe("a proof's places settled a few a call (HOR-8839)", () => {
  it("a moderator's settle behind 200 places waiting on their chain, 40 gapped rows and 30 held places: a few a call, the alarm and the next calls the rest, to the same end", async () => {
    const a = account({ places: 200, gapped: 40, held: 30, d1Ms: 1 });
    const now = T0 + 30 * 86_400_000;
    const first = await call(a, (r) => r.settle(a.gap, now, false, true));
    expect(first.out).toMatchObject({ run: a.gap });
    // The gap and FOLLOW_STEPS_MOST places, no more: the rest noted, the alarm set.
    expect(first.rows).toBeLessThanOrEqual(FOLLOW_STEPS_MOST + 1);
    expect([...a.proofs(a.ids.places), ...a.proofs(a.ids.held)].filter((p) => p === 'proven').length).toBe(FOLLOW_STEPS_MOST);
    expect(a.alarm.at).toBe(now + FOLLOW_AGAIN_MS);
    const calls: { rows: number; d1: number; statements: number; ms: number }[] = [first];
    for (let i = 0; i < 200 && a.sql.exec('SELECT 1 FROM chain_settles UNION ALL SELECT 1 FROM releases_due').toArray().length; i++) {
      a.alarm.at = null;
      const next = await call(a, (r) => r.finishVerdicts(now + (i + 1) * FOLLOW_AGAIN_MS));
      expect(next.rows).toBeLessThanOrEqual(FOLLOW_STEPS_MOST);
      calls.push(next);
    }
    // Every place proven and on its board proven, every gapped row written again, every held place settled.
    expect(a.proofs(a.ids.places).every((p) => p === 'proven')).toBe(true);
    expect(a.board(a.ids.places).every((p) => p === 'proven')).toBe(true);
    expect(a.board(a.ids.gapped).every((p) => p === 'proven')).toBe(true);
    expect(a.proofs(a.ids.held).every((p) => p === 'proven')).toBe(true);
    expect(a.board(a.ids.held).every((p) => p === 'proven')).toBe(true);
    expect(a.sql.exec('SELECT run FROM gapped_rows').toArray()).toEqual([]);
    // Done, nothing left and no alarm asked for it.
    expect(a.sql.exec('SELECT 1 FROM chain_settles UNION ALL SELECT 1 FROM releases_due').toArray()).toEqual([]);
    expect(calls.at(-1)!.rows).toBe(0);
    expect(a.alarm.at).toBeNull();
    expect(calls.length).toBeGreaterThanOrEqual(Math.ceil(270 / FOLLOW_STEPS_MOST));
    const most = (k: 'rows' | 'd1' | 'statements' | 'ms') => Math.max(...calls.map((c) => c[k]));
    // Each call's object statements stay bounded (the 30 Nov verdict ran thousands).
    expect(most('statements')).toBeLessThan(400);
    console.log(JSON.stringify({ calls: calls.length, mostRows: most('rows'), mostD1: most('d1'), mostStatements: most('statements'), mostMs: Math.round(most('ms')), allMs: Math.round(calls.reduce((n, c) => n + c.ms, 0)) }));
  });

  it("two players' apps proving the gap (HOR-8829's verdicts, playerReplays.ts settle): the same few a call, the rest by the next calls", async () => {
    const a = account({ places: 60, gapped: 0, held: 0 });
    const now = T0 + 30 * 86_400_000;
    const job = `${ID}:${MODE}:${a.gap}:1`;
    a.sql.exec("UPDATE replay_jobs SET state = 'queued', tries = 0 WHERE id = ?", job);
    const v: ReplayVerdict = { v: JOB_VERSION, id: job, place: 'players', parted: null, agreed: [1], died: null, end: 'quit', items: {}, gold: 0, xp: 0, reach: {}, marks: [], lastBosses: [], codexes: [], ticks: 900, seconds: 1, bootSeconds: 0, maxRssMB: 0 };
    const first = await call(a, (r) => r.verdict(v, now, true));
    expect(first.out.judged).toBe('proven');
    expect(a.proofs([a.gap])).toEqual(['proven']);
    expect(first.rows).toBeLessThanOrEqual(FOLLOW_STEPS_MOST + 1);
    expect(a.proofs(a.ids.places).filter((p) => p === 'proven').length).toBeLessThanOrEqual(FOLLOW_STEPS_MOST);
    for (let i = 0; i < 40 && a.sql.exec('SELECT 1 FROM chain_settles UNION ALL SELECT 1 FROM releases_due').toArray().length; i++) {
      const next = await call(a, (r) => r.finishVerdicts(now + (i + 1) * FOLLOW_AGAIN_MS));
      expect(next.rows).toBeLessThanOrEqual(FOLLOW_STEPS_MOST);
    }
    expect(a.proofs(a.ids.places).every((p) => p === 'proven')).toBe(true);
    expect(a.board(a.ids.places).every((p) => p === 'proven')).toBe(true);
  });

  it("a place whose settle fails on the way is next for the next call: none is skipped", async () => {
    const a = account({ places: 8, gapped: 0, held: 0 });
    const now = T0 + 30 * 86_400_000;
    const prepare = a.s.env.DB.prepare;
    let fail = true;
    (a.s.env.DB as { prepare: unknown }).prepare = (q: string) => {
      if (fail && q.trim().startsWith('INSERT INTO board_runs') && a.proofs(a.ids.places).filter((p) => p === 'proven').length === 3) throw new Error('D1 down');
      return prepare(q);
    };
    await expect(call(a, (r) => r.settle(a.gap, now, false, true))).rejects.toThrow('D1 down');
    fail = false;
    for (let i = 0; i < 5; i++) await call(a, (r) => r.finishVerdicts(now + i));
    expect(a.board(a.ids.places)).toEqual(Array(8).fill('proven'));
  });

  it('a row taken off is deleted from D1 once, not at each write again while it still places nowhere', async () => {
    const a = account({ places: 1, gapped: 0, held: 0 });
    const host: BoardHost = { sql: a.sql, env: a.s.env, account: { id: ID, created: T0 }, mode: MODE, load: () => ({ save: {} as never }) };
    const [run] = a.ids.places;
    await publishRun(host, run, T0);
    expect(a.board([run])).toEqual(['checking']);
    // It places nowhere now (unranked): taken off once.
    a.sql.exec('UPDATE runs SET ranked = 0 WHERE id = ?', run);
    await publishRun(host, run, T0 + 1);
    expect(a.board([run])).toEqual([undefined]);
    expect(a.d1.rows).toBe(2);
    expect(a.sql.exec('SELECT hash FROM board_sent WHERE run = ?', run).one().hash).toBe(NO_ROW);
    await publishRun(host, run, T0 + 2);
    await publishRun(host, run, T0 + 3);
    expect(a.d1.rows).toBe(2);
    // A moderator's repair deletes it whatever the object last did; placing again, it's written.
    await publishRun(host, run, T0 + 4, true);
    expect(a.d1.rows).toBe(3);
    a.sql.exec('UPDATE runs SET ranked = 1 WHERE id = ?', run);
    await publishRun(host, run, T0 + 5);
    expect(a.board([run])).toEqual(['checking']);
    // A run that never had a row keeps no hash for it (no row of the object's written): D1 is asked, as before.
    await publishRun(host, a.gap, T0);
    expect(a.sql.exec('SELECT hash FROM board_sent WHERE run = ?', a.gap).toArray()).toEqual([]);
  });
});
