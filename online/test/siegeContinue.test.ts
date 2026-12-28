// A CONTINUE of a saved Siege run is a run of The Siege (HOR-9071, HOR-9072): its ticket's kind is `continue`, its
// Terror tier the saved run's, so the statistics' luck read it against a Terror tier's table (replays.ts runStats) where
// a ticket of kind `siege` was read as any run outside Terror. Both read The Siege by the saved run its start save holds
// (rules().siegeRun, as its batches were read), or, its start save archived, by a Siege best its batches wrote.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { ensureReplayTables, Replays } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureSiegeTables } from '../src/siegeRows.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

// The game's own fresh save, imported as the other tests do: the online tests type-check without the game's DOM.
const { freshSave } = (await import('../../src/game/meta.ts' as string)) as { freshSave(hardcore: boolean, born: number): unknown };

const T0 = Date.UTC(2026, 11, 1);
const ID = 'aCCCCCCCCCCCC';
const CLS = 'paladin';

/** Her saved run as CONTINUE starts it, one of The Siege's when `siege` (siegeCheck.ts siegeRunOf), else a Terror tier's. */
const savedRun = (siege: boolean) => ({ version: 23, heroes: { [CLS]: { run: { time: 300, run: siege ? { siege: { infernal: false, began: 0, jumps: 0, acts: 2, deepest: 6 } } : {} } } } });

/** A two-minute CONTINUE on tier 3's ticket, its start save `start` ('' once archived), its statistics read. */
async function statsOf(start: unknown, best = false) {
  const s = testServer({ REPLAY_SAMPLE: 'none' });
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nCCCCC', T0, 'active');
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  ensureSiegeTables(sql);
  sql.exec(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
     VALUES ('rc1', ?, 'continue', 'hell', 3, 'dev', 'd', 1, ?, 'ended', ?, 'quit', 1, NULL, 1, 'c', 3600, ?, 1, 0, 0, 0, 0, 0, 0, NULL, ?, 'checking', 0)`,
    CLS, T0, T0 + 120_000, T0 + 120_000, typeof start === 'string' ? start : JSON.stringify(start),
  );
  if (best) sql.exec("INSERT INTO siege_results (run, tier, time, kills, infernal, level, at) VALUES ('rc1', 6, 400, 300, 0, 80, ?)", T0);
  const replays = new Replays({ sql, env: s.env, account: { id: ID, created: T0 }, mode: 'softcore', load: () => ({ version: 1, save: freshSave(false, T0) as never }), write: () => undefined, state: () => 'active' } as never);
  const run = sql.exec('SELECT * FROM runs WHERE id = ?', 'rc1').one() as never;
  await replays.runStats(run, T0 + 120_000, { flagDays: 99 } as never);
  return JSON.parse(sql.exec<{ stats: string }>("SELECT stats FROM run_stats WHERE run = 'rc1'").one().stats) as { tierRares: number | null };
}

describe('a CONTINUE of a saved Siege run is read as The Siege (HOR-9071, HOR-9072)', () => {
  it("its luck is read outside a Terror tier's table, as a Siege ticket's", async () => {
    expect((await statsOf(savedRun(true))).tierRares).toBeNull();
  });

  it("a CONTINUE of a Terror tier's saved run is still read against its tier's table", async () => {
    expect((await statsOf(savedRun(false))).tierRares).toBeGreaterThan(0);
  });

  it('its start save archived, a Siege best its batches wrote tells', async () => {
    expect((await statsOf('', true)).tierRares).toBeNull();
    expect((await statsOf('')).tierRares).toBeGreaterThan(0);
  });
});
