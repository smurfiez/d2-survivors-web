// The one-off pass over places held behind a refusal before HOR-9072's split (replays.ts rechain), on an account object
// built row by row: its dry run counts a place as `settleRun` would settle it (its own acts, the jobs it waits on, a
// hold on a refused run whose gear its replay never made, a hidden account), and a call reads a bounded share of the
// account (its unproven runs once, so many refused runs afresh), the next call the rest.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { ensureReplayTables, RECHAIN_READS_MOST, RECHAIN_RUNS_MOST, Replays, SOFT_READS_A_CALL } from '../src/replays.ts';
import { JOB_VERSION, type ReplayVerdict } from '../src/replayJob.ts';
import { ensureRunTables } from '../src/runs.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

const T0 = Date.UTC(2026, 11, 1);
const ID = 'aRRRRRRRRRRRR';
const MODE = 'softcore';
const CLS = 'paladin';
const NOW = T0 + 86_400_000;

/**
 * An account object with `refused` runs its replays refused by a mismatch (each parted at once, its gains none, its
 * refusal followed up and held for review), oldest first, then `places` clears being checked after them, each held on
 * its chain. `save`: the account's save, as `load` gives it.
 */
function account(refused: number, places: number, save: Record<string, unknown> = {}) {
  const s = testServer({ REPLAY_SAMPLE: 'none' });
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nRRRRR', T0, 'active');
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  const insert = (id: string, started: number, tier: number | null, reason: string, proof: string) =>
    sql.exec(
      `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
       VALUES (?, ?, ?, 'hell', ?, 'dev', 'd', 1, ?, 'ended', ?, ?, 1, NULL, 1, 'c', 1800, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', ?, 0)`,
      id, CLS, tier === null ? 'run' : 'terror', tier, started, started + 60_000, reason, started + 60_000, proof,
    );
  const ids = { refused: [] as string[], places: [] as string[] };
  let at = T0;
  for (let i = 0; i < refused; i++, at += 60_000) {
    const id = `rr${String(i).padStart(15, '0')}`;
    insert(id, at, null, 'quit', 'refused');
    sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', ?)", id, at);
    const job = `${ID}:${MODE}:${id}:1`;
    const judged = { kind: 'refused', act: 1, tick: 30, why: "the world's checksum differs" };
    const verdict: ReplayVerdict & { judged: unknown } = { v: JOB_VERSION, id: job, parted: { act: 1, tick: 30, why: judged.why }, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 30, seconds: 1, bootSeconds: 1, maxRssMB: 600, judged };
    sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, applied) VALUES (?, ?, 1, 0, 'chain', 400, 'done', 1, ?, ?, ?, 1)", job, id, at, at + 1, JSON.stringify(verdict));
    sql.exec("INSERT INTO refusal_holds (run, state, why, at, job, judged) VALUES (?, 'held', 'held', ?, ?, ?)", id, at, job, at + 1);
    sql.exec("INSERT INTO run_stats (run, stats, flags, at) VALUES (?, '{\"minutes\":1}', '[]', ?)", id, at);
    ids.refused.push(id);
  }
  for (let i = 0; i < places; i++, at += 60_000) {
    const id = `rp${String(i).padStart(15, '0')}`;
    insert(id, at, 120, 'won', 'checking');
    sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", id, at);
    sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, 500, ?)', id, at);
    ids.places.push(id);
  }
  const state = { now: 'active' as 'active' | 'hidden' };
  const retries: number[] = [];
  const replays = () =>
    new Replays({ sql, env: s.env, account: { id: ID, created: T0 }, mode: MODE, load: () => ({ version: 1, save: save as never }), write: () => undefined, state: () => state.now, retryAt: (at: number) => void retries.push(at) } as never);
  const kept = () => sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM chain_soft').one().n;
  const noted = () => sql.exec<{ run: string; gear: number }>('SELECT run, gear FROM chain_unread ORDER BY run').toArray();
  const proof = (id: string) => sql.exec<{ proof: string | null }>('SELECT proof FROM runs WHERE id = ?', id).one().proof;
  /** The object's private steps, as the account's calls reach them. */
  const inner = () => replays() as unknown as { settleRun(run: unknown, now: number): Promise<void>; gearRefused(run: unknown, now: number): Promise<'refused' | 'waiting' | null>; run(id: string): unknown };
  return { s, sql, ids, replays, state, kept, retries, noted, proof, inner };
}

describe("the one-off pass's dry run and its bounds (HOR-9072)", () => {
  it('counts each place as it would settle, nothing written: whole once its soft refusals pass', async () => {
    const a = account(2, 3);
    const dry = await a.replays().rechain(false, NOW);
    expect(dry).toMatchObject({ places: 3, release: 3, wait: 0, stuck: 0, shut: false, unread: 0 });
    expect(dry.passes.map((p) => p.run)).toEqual(a.ids.refused);
    expect(a.kept()).toBe(0);
    expect(a.s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'chain-pass'").get()).toEqual({ n: 0 });
  });

  it("waits on a place whose own acts aren't proven, or a job it waits on still queued", async () => {
    const a = account(1, 3);
    a.sql.exec("DELETE FROM act_proofs WHERE run = ? AND state = 'proven'", a.ids.places[0]);
    a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES ('j-backlog', ?, 1, 0, 'backlog', 300, 'queued', 0, ?)", a.ids.places[0], T0);
    a.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, 'j-backlog', 'backlog')", a.ids.places[1]);
    // The first place unproven is in the chains of the two after it too: all three wait.
    expect(await a.replays().rechain(false, NOW)).toMatchObject({ places: 3, release: 0, wait: 3, stuck: 0 });
    a.sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', ?)", a.ids.places[0], T0);
    expect(await a.replays().rechain(false, NOW)).toMatchObject({ places: 3, release: 2, wait: 1, stuck: 0 });
  });

  it("holds for good a place wearing gear a passed run brought that its replay never made (holdStands)", async () => {
    const a = account(1, 2, { equippedByClass: { [CLS]: { weapon: { id: 'i-sword' } } } });
    const [run] = a.ids.refused;
    a.sql.exec("INSERT INTO run_items (run, act, id, hash) VALUES (?, 1, 'i-sword', 'h1')", run);
    a.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, ?, 'item')", a.ids.places[1], `${ID}:${MODE}:${run}:1`);
    const dry = await a.replays().rechain(false, NOW);
    expect(dry).toMatchObject({ places: 2, release: 1, stuck: 1 });
    expect(dry.passes.map((p) => p.run)).toEqual([run]);
  });

  it('settles nothing for a hidden or banned account: its places go on once it is shown again', async () => {
    const a = account(2, 3);
    a.state.now = 'hidden';
    expect(await a.replays().rechain(true, NOW)).toMatchObject({ places: 3, release: 0, wait: 3, stuck: 0, shut: true, passes: [], holds: [] });
    expect(a.kept()).toBe(0);
  });

  it('reads so many refused runs afresh a call, the rest unread, waiting; the next call reads them', async () => {
    expect(RECHAIN_READS_MOST).toBeGreaterThan(0);
    const a = account(5, 2);
    const first = await a.replays().rechain(false, NOW, { runs: RECHAIN_RUNS_MOST, reads: 3 });
    expect(first).toMatchObject({ places: 2, release: 0, wait: 2, stuck: 0, unread: 2 });
    expect(first.passes.map((p) => p.run)).toEqual(a.ids.refused.slice(0, 3));
    // Applied, the three are kept; the next call reads the two left, a decision kept costs no read.
    await a.replays().rechain(true, NOW, { runs: RECHAIN_RUNS_MOST, reads: 3 });
    expect(a.kept()).toBeGreaterThanOrEqual(3);
    const next = await a.replays().rechain(false, NOW, { runs: RECHAIN_RUNS_MOST, reads: 2 });
    expect(next).toMatchObject({ unread: 0 });
    expect(a.kept()).toBe(5);
  });

  it("reads the account's unproven runs once, so many: a place past them waits for the next call", async () => {
    const a = account(3, 3);
    // Two of the three refused runs read: every place after them is past what this call read.
    expect(await a.replays().rechain(false, NOW, { runs: 2, reads: RECHAIN_READS_MOST })).toMatchObject({ places: 3, release: 0, wait: 3 });
    expect(await a.replays().rechain(false, NOW)).toMatchObject({ places: 3, release: 3, wait: 0 });
  });

  it("a hard refusal holds every place after it, a refusal not yet followed up waits, and neither is kept as passed", async () => {
    const a = account(2, 2);
    a.sql.exec(`UPDATE run_stats SET flags = '["regular inputs"]' WHERE run = ?`, a.ids.refused[0]);
    a.sql.exec('UPDATE replay_jobs SET applied = 0 WHERE run = ?', a.ids.refused[1]);
    a.sql.exec('DELETE FROM refusal_holds WHERE run = ?', a.ids.refused[1]);
    const dry = await a.replays().rechain(true, NOW);
    expect(dry).toMatchObject({ places: 2, release: 0, stuck: 2 });
    expect(dry.holds).toEqual([{ run: a.ids.refused[0], why: expect.stringContaining('regular inputs'), refusal: expect.any(String) }]);
    // The one not followed up: nothing kept, read again once it is.
    expect(a.sql.exec<{ run: string }>('SELECT run FROM chain_soft').toArray().map((r) => r.run)).toEqual([a.ids.refused[0]]);
  });

  describe('a decision kept till the run is judged again or a moderator settles it', () => {
    const verdictOf = (job: string, extra: Partial<ReplayVerdict> = {}): ReplayVerdict => ({ v: JOB_VERSION, id: job, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 30, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...extra });

    it('a re-check of the run (a new verdict) forgets it: decided again by what that verdict says', async () => {
      const a = account(1, 1);
      const [run] = a.ids.refused;
      await a.replays().rechain(true, NOW);
      expect(a.sql.exec<{ pass: number }>('SELECT pass FROM chain_soft WHERE run = ?', run).one().pass).toBe(1);
      // The hourly sweep's re-check (recheckRefused): a new job, its verdict refusing it on a claim this time.
      const job = `${ID}:${MODE}:${run}:1:again`;
      a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES (?, ?, 1, 0, 'recheck', 300, 'queued', 0, ?)", job, run, NOW);
      // An item it claimed that the re-check's replay played past and never made.
      a.sql.exec("INSERT INTO run_items (run, act, id, hash) VALUES (?, 1, 'i-ring', 'h-ring')", run);
      await a.replays().verdict(verdictOf(job), NOW + 1);
      expect(a.sql.exec<{ verdict: string }>('SELECT verdict FROM replay_jobs WHERE id = ?', job).one().verdict).toContain('"kind":"refused"');
      const now = a.sql.exec<{ pass: number; why: string }>('SELECT pass, why FROM chain_soft WHERE run = ?', run).toArray()[0];
      // Refused again, by a claim its replay played past: hard, never the pass kept before.
      expect(now?.pass ?? 0).toBe(0);
      expect((await a.replays().judgeSoft([run], NOW + 2, false)).get(run)).toMatchObject({ pass: false });
    });

    it("a moderator's settle of its hold forgets it: punished (applied), it holds; dropped, it's decided again", async () => {
      const a = account(2, 1);
      const [first, second] = a.ids.refused;
      await a.replays().rechain(true, NOW);
      expect(a.kept()).toBe(2);
      expect(await a.replays().settleHeld(first, true, NOW + 1)).toEqual({ run: first, held: 'applied' });
      expect(a.sql.exec('SELECT 1 FROM chain_soft WHERE run = ?', first).toArray()).toEqual([]);
      expect((await a.replays().judgeSoft([first], NOW + 2)).get(first)).toMatchObject({ pass: false, kept: false, why: expect.stringContaining('hidden or banned') });
      // The other refusal's hold dropped: read again, a pass again.
      expect(await a.replays().settleHeld(second, false, NOW + 3)).toEqual({ run: second, held: 'dropped' });
      expect(a.sql.exec('SELECT 1 FROM chain_soft WHERE run = ?', second).toArray()).toEqual([]);
      a.state.now = 'active';
      expect((await a.replays().judgeSoft([second], NOW + 4)).get(second)).toMatchObject({ pass: true });
    });

    it("a Hardcore tail's verdict on the run forgets it too: a tail that refutes it after a pass drops the pass", async () => {
      const a = account(1, 1);
      const [run] = a.ids.refused;
      await a.replays().rechain(true, NOW);
      expect(a.kept()).toBe(1);
      const job = `${ID}:${MODE}:${run}:tail`;
      a.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at) VALUES (?, ?, 1, 1, 'tail', 300, 'queued', 0, ?)", job, run, NOW);
      a.sql.exec("INSERT INTO run_items (run, act, id, hash) VALUES (?, 1, 'i-ring', 'h-ring')", run);
      await a.replays().verdict(verdictOf(job), NOW + 1);
      expect(a.sql.exec<{ state: string }>('SELECT state FROM replay_jobs WHERE id = ?', job).one().state).toBe('done');
      expect(a.sql.exec<{ pass: number }>('SELECT pass FROM chain_soft WHERE run = ?', run).toArray()[0]?.pass ?? 0).toBe(0);
    });

    it('an account hidden since a pass was kept holds before the pass is read', async () => {
      const a = account(1, 1);
      const [run] = a.ids.refused;
      await a.replays().rechain(true, NOW);
      a.state.now = 'hidden';
      expect((await a.replays().judgeSoft([run], NOW + 1)).get(run)).toMatchObject({ pass: false, kept: false });
    });
  });

  it('a chain round reads so many refused runs afresh a call: the rest wait, not stuck, and a later round reads them', async () => {
    expect(SOFT_READS_A_CALL).toBe(5);
    const a = account(7, 0);
    const out = await a.replays().judgeSoft(a.ids.refused, NOW, true, SOFT_READS_A_CALL);
    expect([...out.values()].filter((d) => d.unread)).toHaveLength(2);
    expect([...out.values()].filter((d) => d.pass)).toHaveLength(5);
    expect(a.kept()).toBe(5);
    const next = await a.replays().judgeSoft(a.ids.refused, NOW, true, SOFT_READS_A_CALL);
    expect([...next.values()].every((d) => d.pass && !d.unread)).toBe(true);
    expect(a.kept()).toBe(7);
  });

  describe('a place waiting on refused runs not read this call is settled again (unreadStep)', () => {
    it("a chain round's: noted, the alarm asked, and the next follow-up reads the rest and settles it", async () => {
      const a = account(SOFT_READS_A_CALL + 2, 1);
      const [place] = a.ids.places;
      await a.inner().settleRun(a.inner().run(place), NOW);
      expect(a.proof(place)).toBe('checking');
      expect(a.noted()).toEqual([{ run: place, gear: 0 }]);
      expect(a.retries.length).toBeGreaterThan(0);
      await a.replays().followUpDue(NOW + 2_000);
      expect(a.kept()).toBe(SOFT_READS_A_CALL + 2);
      expect(a.noted()).toEqual([]);
      expect(a.proof(place)).not.toBe('checking');
    });

    it('a hold on refused runs reads so many a settle: the rest stand till read, the place noted and settled later', async () => {
      const a = account(SOFT_READS_A_CALL + 2, 1);
      const [place] = a.ids.places;
      // Out of its chain (its round asks nothing): held on each refused run's job instead.
      a.sql.exec('DELETE FROM replay_chains WHERE run = ?', place);
      for (const run of a.ids.refused) a.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, ?, 'backlog')", place, `${ID}:${MODE}:${run}:1`);
      await a.inner().settleRun(a.inner().run(place), NOW);
      expect(a.kept()).toBe(SOFT_READS_A_CALL);
      expect(a.proof(place)).toBe('checking');
      expect(a.noted()).toEqual([{ run: place, gear: 0 }]);
      await a.replays().followUpDue(NOW + 2_000);
      expect(a.kept()).toBe(SOFT_READS_A_CALL + 2);
      expect(a.noted()).toEqual([]);
      expect(a.proof(place)).not.toBe('checking');
    });

    it("gear from a refused run not read yet waits, never refused for it: read later, it's on its board", async () => {
      const n = SOFT_READS_A_CALL + 1;
      const gear = Object.fromEntries(Array.from({ length: n }, (_, i) => [`slot${i}`, { id: `i-g${i}` }]));
      const a = account(n, 1, { equippedByClass: { [CLS]: gear } });
      // Each refused run brought a piece its replay made (act 1 agreed, the part in act 2): a soft refusal taints none.
      a.ids.refused.forEach((run, i) => {
        a.sql.exec("INSERT INTO run_items (run, act, id, hash) VALUES (?, 1, ?, 'h')", run, `i-g${i}`);
        const job = `${ID}:${MODE}:${run}:1`;
        const v = JSON.parse(a.sql.exec<{ verdict: string }>('SELECT verdict FROM replay_jobs WHERE id = ?', job).one().verdict);
        a.sql.exec('UPDATE replay_jobs SET verdict = ? WHERE id = ?', JSON.stringify({ ...v, agreed: [1], parted: { ...v.parted, act: 2 }, items: { [`i-g${i}`]: ['h'] } }), job);
      });
      const [place] = a.ids.places;
      expect(await a.inner().gearRefused(a.inner().run(place), NOW)).toBe('waiting');
      expect(await a.inner().gearRefused(a.inner().run(place), NOW + 1)).toBeNull();
    });
  });
});
