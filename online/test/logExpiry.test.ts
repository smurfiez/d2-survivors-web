// HOR-9552 (the owner's 19 Dec: "30 days"): an unproven run that never placed keeps its logs 30 days after it ended,
// then they go (replays.ts sweepLogs, `expiring`), marked LOGS_EXPIRED and settled for the proven chain, so no later
// place waits behind it "being checked" for good (HOR-7772's undoing of the old 90-day sweep). Never a run a place, a
// replay or a sign holds; a pass at most EXPIRE_MOST. And the logs are gzipped as they're put, every reader taking both
// them and the plain JSON put before (logStore.ts). On an account object built row by row, its bucket in memory.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables } from '../src/boardRows.ts';
import { chainOf, chainStart, ensureChainTables, LOGS_EXPIRED, LOGS_SWEPT } from '../src/chain.ts';
import { gzipJson, isGzip, logJson, logText } from '../src/logStore.ts';
import { ensureReplayTables, EXPIRE_AGAIN_MS, EXPIRE_MOST, LOGS_AGAIN_MS, LOGS_UNPROVEN_MS, logKey, Replays, tailKey } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureSiegeTables } from '../src/siegeRows.ts';
import { FakeStorage, fakeBucket } from './bindings.ts';
import { testServer } from './fakes.ts';

const T0 = Date.UTC(2026, 10, 1);
const ID = 'aEEEEEEEEEEEE';
const CLS = 'amazon';
const DAY = 86_400_000;

/** An account object in `mode` whose runs are put row by row, each one's logs in the bucket. */
function account(mode: 'softcore' | 'hardcore' = 'softcore', chain = '10') {
  const runs = fakeBucket();
  const s = testServer({ RUNS: runs, REPLAY_SAMPLE: 'none', REPLAY_CHAIN_RUNS: chain });
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nEEEEE', T0, 'active');
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  /** A run ended a minute after `started`, its logs in R2 (`archived` 1), unproven unless `proof` says. */
  const run = (id: string, started: number, o: { proof?: string | null; tier?: number | null; reason?: string; archived?: number } = {}) => {
    sql.exec(
      `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden, archived)
       VALUES (?, ?, ?, 'hell', ?, 'dev', 'd', 1, ?, 'ended', ?, ?, 1, NULL, 1, 'c', 1800, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', ?, 0, ?)`,
      id, CLS, o.tier ? 'terror' : 'run', o.tier ?? null, started, started + 60_000, o.reason ?? 'quit', started + 60_000, o.proof ?? null, o.archived ?? 1,
    );
    if ((o.archived ?? 1) === 1) {
      // Put plain, as every build before HOR-9552 put them.
      runs.objects.set(logKey(ID, mode, id), new TextEncoder().encode(JSON.stringify({ run: id })));
      if (mode === 'hardcore') runs.objects.set(tailKey(ID, mode, id), new TextEncoder().encode(JSON.stringify({ n: 9 })));
    }
    return id;
  };
  const replays = () =>
    new Replays({ sql, env: s.env, account: { id: ID, created: T0 }, mode, load: () => ({ version: 1, save: {} as never }), write: () => undefined, state: () => 'active', retryAt: () => undefined } as never);
  const inner = () => replays() as unknown as {
    settleRun(run: unknown, now: number): Promise<void>;
    run(id: string): unknown;
    advancePoint(): void;
    queue(run: unknown, upTo: number, tail: boolean, reason: string, priority: number, now: number): Promise<string | null>;
    logs(run: unknown): Promise<unknown>;
    tail(run: unknown): Promise<unknown>;
    archive(run: unknown, now: number): Promise<void>;
  };
  const archived = (id: string) => sql.exec<{ archived: number }>('SELECT archived FROM runs WHERE id = ?', id).one().archived;
  const proof = (id: string) => sql.exec<{ proof: string | null }>('SELECT proof FROM runs WHERE id = ?', id).one().proof;
  const logs = (id: string) => [...runs.objects.keys()].filter((k) => k.includes(id));
  const due = () => sql.exec<{ due: number | null }>('SELECT due FROM log_sweep').toArray()[0]?.due ?? null;
  return { s, sql, runs, run, replays, inner, archived, proof, logs, due };
}

describe('an unproven run that never placed: its logs go 30 days after it ended (HOR-9552)', () => {
  it('kept till then, then deleted and marked LOGS_EXPIRED, its board row passed by; no replay asked after', async () => {
    const a = account();
    const id = a.run('re0000000000000001', T0);
    a.s.db.prepare(
      "INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, 'p', 'softcore', 1, ?, 1, 0, 60, 0, 'unchecked', 0, '{}', '{}', 0)",
    ).run(id, ID, CLS);
    const ended = T0 + 60_000;
    expect(await a.replays().sweepLogs(ended + LOGS_UNPROVEN_MS - DAY / 2)).toBe(0);
    expect(a.logs(id)).toHaveLength(1);
    // Not yet due: the next pass at its 30 days, a day on at the soonest.
    expect(a.due()).toBe(ended + LOGS_UNPROVEN_MS - DAY / 2 + LOGS_AGAIN_MS);
    expect(await a.replays().sweepLogs(ended + LOGS_UNPROVEN_MS - 1)).toBe(0);
    expect(await a.replays().sweepLogs(ended + LOGS_UNPROVEN_MS)).toBe(1);
    expect(a.logs(id)).toEqual([]);
    expect(a.archived(id)).toBe(LOGS_EXPIRED);
    expect(a.proof(id)).toBeNull();
    expect(a.s.db.prepare('SELECT logs_gone FROM board_runs WHERE id = ?').get(id)).toEqual({ logs_gone: 1 });
    // Nothing left: no due.
    expect(a.due()).toBeNull();
    // No replay can be asked of it, by anything.
    expect(await a.inner().queue(a.inner().run(id), 1, false, 'background', 1, ended + LOGS_UNPROVEN_MS)).toBeNull();
    expect(await a.replays().placeLater(id, ended + LOGS_UNPROVEN_MS)).toBe(false);
  });

  it("a Hardcore run's tail goes with it", async () => {
    const a = account('hardcore');
    const id = a.run('re0000000000000002', T0);
    expect(a.logs(id)).toHaveLength(2);
    await a.replays().sweepLogs(T0 + LOGS_UNPROVEN_MS + DAY);
    expect(a.logs(id)).toEqual([]);
    expect(a.archived(id)).toBe(LOGS_EXPIRED);
  });

  const NOW = T0 + LOGS_UNPROVEN_MS + 10 * DAY;
  const held: [string, (a: ReturnType<typeof account>, id: string) => void][] = [
    ['being checked (a place waiting)', (a, id) => a.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ?", id)],
    ['shown unproven (accepted)', (a, id) => a.sql.exec("UPDATE runs SET proof = 'accepted' WHERE id = ?", id)],
    ['locked (her tail awaited)', (a, id) => a.sql.exec('UPDATE runs SET locked = 1 WHERE id = ?', id)],
    ['a replay queued', (a, id) => a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES (?, ?, 1, 0, 'background', 1, 'queued', 0, ?)", `${id}:1`, id, T0)],
    ['a replay that erred (no replay plays it)', (a, id) => a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES (?, ?, 1, 0, 'background', 1, 'error', 3, ?)", `${id}:1`, id, T0)],
    ['a placing job once (its board)', (a, id) => a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, board) VALUES (?, ?, 1, 0, 'place', 1, 'dropped', 0, ?, 'tier')", `${id}:1`, id, T0)],
    ['a place on its chain', (a, id) => a.sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', id, T0)],
    ['a place held on jobs', (a, id) => a.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, 'x:1', 'item')", id)],
    ['a later place waiting on its chain', (a) => {
      a.run('rp0000000000000009', T0 + DAY, { proof: 'checking', tier: 120, reason: 'won' });
      a.sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', 'rp0000000000000009', T0);
    }],
    ['a player audit', (a, id) => a.sql.exec("INSERT INTO player_audits (run, job, at) VALUES (?, 'x:1', ?)", id, T0)],
    ['an act refused', (a, id) => a.sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', ?)", id, T0)],
    ['flags on its statistics', (a, id) => a.sql.exec(`INSERT INTO run_stats (run, stats, flags, at) VALUES (?, '{}', '["luck"]', ?)`, id, T0)],
    ['a batch at fault', (a, id) => a.sql.exec('UPDATE runs SET faulted = 1 WHERE id = ?', id)],
    ['a modified client', (a, id) => a.sql.exec("INSERT INTO modified_runs (run, why, at) VALUES (?, 'x', ?)", id, T0)],
    ['a best of The Siege', (a, id) => {
      ensureSiegeTables(a.sql);
      a.sql.exec('INSERT INTO siege_results (run, tier, time, kills, infernal, level, at) VALUES (?, 1, 60, 10, 0, 1, ?)', id, T0);
    }],
  ];
  it.each(held)('never one with %s', async (_why, hold) => {
    const a = account();
    const id = a.run('re0000000000000003', T0);
    hold(a, id);
    await a.replays().sweepLogs(NOW);
    expect(a.logs(id)).toHaveLength(1);
    expect(a.archived(id)).toBe(1);
    // Looked at again a day on, as a refused one with a replay waiting is; never one shown unproven (its audit proves it).
    expect(a.due()).toBe(_why.startsWith('shown') ? null : NOW + LOGS_AGAIN_MS);
  });

  it('one after the account\'s latest place waiting on its chain goes; one before it stays', async () => {
    const a = account();
    const before = a.run('re0000000000000004', T0);
    a.run('rp0000000000000005', T0 + DAY, { proof: 'checking', tier: 120, reason: 'won' });
    a.sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', 'rp0000000000000005', T0);
    const after = a.run('re0000000000000006', T0 + 2 * DAY);
    await a.replays().sweepLogs(NOW);
    expect(a.archived(before)).toBe(1);
    expect(a.archived(after)).toBe(LOGS_EXPIRED);
  });

  it('a pass deletes EXPIRE_MOST at most, oldest first, and comes back by the next hourly cron for the rest', async () => {
    const a = account();
    const ids = Array.from({ length: EXPIRE_MOST + 5 }, (_, i) => a.run(`re${String(i).padStart(16, '0')}`, T0 + i * 60_000));
    expect(await a.replays().sweepLogs(NOW)).toBe(EXPIRE_MOST);
    expect(ids.filter((id) => a.archived(id) === LOGS_EXPIRED)).toEqual(ids.slice(0, EXPIRE_MOST));
    expect(a.due()).toBe(NOW + EXPIRE_AGAIN_MS);
    expect(a.s.db.prepare('SELECT due FROM log_sweeps WHERE account = ?').get(ID)).toEqual({ due: NOW + EXPIRE_AGAIN_MS });
    expect(await a.replays().sweepLogs(NOW + EXPIRE_AGAIN_MS)).toBe(5);
    expect(ids.every((id) => a.archived(id) === LOGS_EXPIRED)).toBe(true);
    expect(a.due()).toBeNull();
  });
});

describe('the proven chain treats an expired run as settled, never as a gap (HOR-9552, HOR-7772)', () => {
  /** An expired run, then a Terror clear after it whose own act is proven, its place waiting on its chain. */
  async function placeAfter(mark: 'expired' | 'unproven' | 'swept') {
    const a = account();
    const old = a.run('re0000000000000007', T0);
    if (mark === 'expired') await a.replays().sweepLogs(T0 + LOGS_UNPROVEN_MS + DAY);
    if (mark === 'swept') a.sql.exec('UPDATE runs SET archived = ? WHERE id = ?', LOGS_SWEPT, old);
    const at = T0 + LOGS_UNPROVEN_MS + 2 * DAY;
    const place = a.run('rp0000000000000008', at, { proof: 'checking', tier: 120, reason: 'won' });
    a.sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", place, at);
    a.sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', place, at);
    return { a, old, place, at };
  }

  it('out of every later chain: a place after it counts, nothing asked of it', async () => {
    const { a, old, place, at } = await placeAfter('expired');
    expect(a.archived(old)).toBe(LOGS_EXPIRED);
    expect(chainOf(a.sql, at, place)).toEqual([]);
    await a.inner().settleRun(a.inner().run(place), at + 60_000);
    expect(a.proof(place)).toBe('proven');
    expect(a.sql.exec("SELECT COUNT(*) AS n FROM replay_jobs WHERE run = ?", old).one().n).toBe(0);
  });

  it('the proven point moves past it, where it stops at one still unproven', async () => {
    for (const mark of ['expired', 'unproven'] as const) {
      const { a, old } = await placeAfter(mark);
      a.inner().advancePoint();
      const started = a.sql.exec<{ started: number }>('SELECT started FROM runs WHERE id = ?', old).one().started;
      if (mark === 'expired') expect(chainStart(a.sql)).toBeGreaterThanOrEqual(started);
      else expect(chainStart(a.sql)).toBe(0);
    }
  });

  it('where it still has its logs, the place waits on its replay (the chain unchanged)', async () => {
    const { a, old, place, at } = await placeAfter('unproven');
    expect(chainOf(a.sql, at, place).map((r) => r.id)).toEqual([old]);
    await a.inner().settleRun(a.inner().run(place), at + 60_000);
    expect(a.proof(place)).toBe('checking');
    expect(a.sql.exec("SELECT COUNT(*) AS n FROM replay_jobs WHERE run = ? AND state = 'queued'", old).one().n).toBe(1);
  });

  it("a refused run's swept logs still hold it (LOGS_SWEPT unchanged)", async () => {
    const { a, place, at } = await placeAfter('swept');
    expect(chainOf(a.sql, at, place)).toHaveLength(1);
    await a.inner().settleRun(a.inner().run(place), at + 60_000);
    expect(a.proof(place)).toBe('checking');
  });
});

describe('run logs gzipped as they are put; old plain ones still read (HOR-9552, logStore.ts)', () => {
  it('gzip round trip, plain JSON read as it was', async () => {
    const value = { run: 'r', batches: [{ n: 1, log: 'x'.repeat(5000) }] };
    const zipped = await gzipJson(value);
    expect(isGzip(zipped)).toBe(true);
    expect(zipped.length).toBeLessThan(JSON.stringify(value).length / 10);
    const object = (bytes: Uint8Array) => ({ arrayBuffer: async () => bytes.slice().buffer });
    expect(await logJson(object(zipped))).toEqual(value);
    const plain = new TextEncoder().encode(JSON.stringify(value));
    expect(isGzip(plain)).toBe(false);
    expect(await logJson(object(plain))).toEqual(value);
    expect(await logText(object(plain))).toBe(JSON.stringify(value));
  });

  it("the account object puts a run's logs gzipped and reads them back, and reads a plain log and tail put before", async () => {
    const a = account('hardcore');
    // Put before: plain JSON.
    const old = a.run('ro0000000000000001', T0);
    expect(await a.inner().logs(a.inner().run(old))).toEqual({ run: old });
    expect(await a.inner().tail(a.inner().run(old))).toEqual({ n: 9 });
    // A run still in the object's storage, archived now: gzipped in R2, read back whole.
    const id = a.run('rn0000000000000001', T0 + DAY, { archived: 0 });
    const before = await a.inner().logs(a.inner().run(id));
    await a.inner().archive(a.inner().run(id), T0 + DAY);
    expect(a.archived(id)).toBe(1);
    const stored = a.runs.objects.get(logKey(ID, 'hardcore', id))!;
    expect(isGzip(stored)).toBe(true);
    expect(await a.inner().logs(a.inner().run(id))).toEqual(before);
  });
});
