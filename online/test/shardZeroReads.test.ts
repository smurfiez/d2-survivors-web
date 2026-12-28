// HOR-9299, 10 Dec, live: the reads the slow log (slowLog.ts) caught holding shard 0's one thread, every player's call
// waiting behind them, each read now by its own index with the same answer as before. Each test keeps the statement as it
// was, runs it and the new one on the same rows, and holds the new one's plan to its index.
import { describe, expect, it } from 'vitest';
import { boards } from '../src/boards.ts';
import { setDial } from '../src/replayCost.ts';
import { sweepPlayerReplays } from '../src/playerReplays.ts';
import { fakeD1 } from './fakes.ts';

type Db = ReturnType<typeof fakeD1>['db'];
const planOf = (db: Db, sql: string, args: unknown[]) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])) as { detail: string }[]).map((r) => r.detail);
const rows = (db: Db, sql: string, args: unknown[]) => db.prepare(sql).all(...(args as never[])).map((r) => ({ ...r }));

/** Every statement prepared on `d1` from now on, with what it was bound to. */
function statements(d1: D1Database) {
  const seen: { sql: string; args: unknown[] }[] = [];
  const prepare = d1.prepare.bind(d1);
  (d1 as { prepare: (text: string) => D1PreparedStatement }).prepare = (text: string) => {
    const statement = prepare(text);
    const bind = statement.bind.bind(statement);
    statement.bind = (...args: unknown[]) => (seen.push({ sql: text, args }), bind(...args));
    return statement;
  };
  return seen;
}

describe('the name search reads the accounts first, then their runs by account (HOR-9299)', () => {
  const SEEN = "(b.account = ?1 OR (b.hidden = 0 AND a.state = 'active'))";
  /** The search as it was: every run of the mode (Terror's, and The Siege's with its board on) joined to its account, then the name looked at. */
  const BEFORE = (siege: boolean) => `SELECT b.player, a.name AS name, b.class, MAX(b.level) AS level, COUNT(*) AS runs, MAX(b.ended) AS last
     FROM (SELECT player, account, mode, class, level, ended, hidden FROM board_runs${siege ? ' UNION ALL SELECT player, account, mode, class, level, ended, hidden FROM siege_runs' : ''}) b JOIN accounts a ON a.id = b.account
     WHERE b.mode = ?2 AND a.name IS NOT NULL AND instr(lower(a.name), ?3) > 0 AND ${SEEN}
     GROUP BY b.player, b.class LIMIT 1000`;

  /**
   * Accounts with names in every case, one in letters SQLite's lower() leaves be, one with none, some hidden or banned;
   * Terror's clears and The Siege's runs in both modes, some hidden; 700 players named alike with two classes each, so a
   * search finds more than its 1,000 (player, class) pairs.
   */
  function fixture() {
    const { d1, db } = fakeD1();
    let seed = 9299;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const names = ['Kara', 'kARAkas', 'Okara', 'Ákara', 'ÁKARA', 'Tyrael', 'Izual', null, 'Karahid', 'Karaban', 'Kara2'];
    const accounts: string[] = [];
    const account = db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)');
    for (const [i, name] of names.entries()) {
      const id = `a${i}`;
      account.run(id, name, name === 'Karahid' ? 'hidden' : name === 'Karaban' ? 'banned' : 'active');
      accounts.push(id);
    }
    for (let i = 0; i < 700; i++) {
      account.run(`z${i}`, `Kazz${i}`, i % 50 === 0 ? 'hidden' : 'active');
      accounts.push(`z${i}`);
    }
    const run = db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '{}', '{}')");
    const siege = db.prepare('INSERT INTO siege_runs (id, account, player, mode, class, tier, kills, time, level, ended, proof, hidden) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?)');
    for (let i = 0; i < 6000; i++) {
      const a = pick(accounts);
      const cls = a.startsWith('z') ? pick(['amazon', 'druid'] as const) : pick(['amazon', 'sorceress', 'druid'] as const);
      run.run(`r${i}`, a, `p${a}`, random() < 0.7 ? 'softcore' : 'hardcore', 1 + Math.floor(random() * 30), cls, 1 + Math.floor(random() * 99), 60 + random() * 600, Math.floor(random() * 1e9), pick(['proven', 'checking', 'refused', 'unchecked'] as const), random() < 0.1 ? 1 : 0);
    }
    for (let i = 0; i < 1500; i++) {
      const a = pick(accounts);
      siege.run(`s${i}`, a, `p${a}`, random() < 0.7 ? 'softcore' : 'hardcore', pick(['amazon', 'paladin'] as const), 1 + Math.floor(random() * 9), 1 + Math.floor(random() * 99), Math.floor(random() * 1e9), pick(['proven', 'checking'] as const), random() < 0.1 ? 1 : 0);
    }
    // A player with The Siege's runs alone, and one whose runs are all hidden.
    account.run('a20', 'Karasiege', 'active');
    siege.run('s-only', 'a20', 'pa20', 'softcore', 'paladin', 3, 40, 5, 'proven', 0);
    account.run('a21', 'Karashy', 'active');
    run.run('r-hid', 'a21', 'pa21', 'softcore', 4, 'amazon', 30, 100, 7, 'proven', 1);
    return { env: { DB: d1 } as unknown as Parameters<typeof boards>[1], db, d1 };
  }

  /** The search's statement as find() sends it, the Siege's board on or off. */
  async function searchSql(on: boolean) {
    const { env, db, d1 } = fixture();
    await setDial(env, 'siegeBoard', on ? 1 : 0, 0);
    const seen = statements(d1);
    const answer = await boards(new Request('https://d2s.test/v1/lb/players?name=kara'), env, 1000, '/players');
    expect(answer.status).toBe(200);
    const found = seen.filter((s) => s.sql.includes('instr(lower('));
    expect(found).toHaveLength(1);
    return { db, sql: found[0].sql, body: (await answer.json()) as { players: { name: string }[] } };
  }

  for (const on of [false, true]) {
    it(`finds the same players, runs and classes as the read of every run, The Siege's board ${on ? 'on' : 'off'}`, async () => {
      const { db, sql, body } = await searchSql(on);
      expect(body.players.length).toBeGreaterThan(3);
      // Her runs of The Siege alone find her with the board on, not off; a player whose runs are all hidden, never.
      expect(body.players.some((p) => p.name === 'Karasiege')).toBe(on);
      expect(body.players.some((p) => p.name === 'Karashy')).toBe(false);
      const viewers = ['', 'a0', 'a8', 'a9', 'a21', 'z0', 'nobody'];
      const keys = ['kara', 'ka', 'ákara', 'kazz', 'kazz1', 'tyr', 'zz', 'qq'];
      let pairs = 0;
      for (const viewer of viewers) {
        for (const mode of ['softcore', 'hardcore']) {
          for (const key of keys) {
            const args = [viewer, mode, key];
            const before = rows(db, BEFORE(on), args);
            expect(rows(db, sql, args), `${viewer} ${mode} ${key}`).toEqual(before);
            pairs = Math.max(pairs, before.length);
          }
        }
      }
      // The 1,000 (player, class) pairs at most, the same first 1,000.
      expect(pairs).toBe(1000);
      // A hidden or banned account's runs show to it alone, and a hidden run to its own player alone.
      expect(rows(db, sql, ['a8', 'softcore', 'karahid']).length).toBeGreaterThan(0);
      expect(rows(db, sql, ['', 'softcore', 'karahid'])).toEqual([]);
      expect(rows(db, sql, ['a21', 'softcore', 'karashy'])).toHaveLength(1);
    });

    it(`reads the runs by each account's index, never the mode's, The Siege's board ${on ? 'on' : 'off'}`, async () => {
      const { db, sql } = await searchSql(on);
      const args = ['', 'softcore', 'kara'];
      const runs = planOf(db, sql, args).filter((step) => /\b(SCAN|SEARCH) (b|board_runs|siege_runs)\b/.test(step));
      expect(runs).toEqual([
        'SEARCH b USING INDEX board_runs_account (account=?)',
        ...(on ? ['SEARCH b USING INDEX siege_runs_account (account=?)'] : []),
      ]);
      // The accounts once, however many tables are read.
      expect(planOf(db, sql, args).filter((step) => /SCAN accounts/.test(step))).toHaveLength(1);
      // As it was: every run of the mode, by the boards' index.
      expect(planOf(db, BEFORE(on), args).some((step) => /^SEARCH (board_runs|siege_runs) USING INDEX \w+ \(mode=\?\)/.test(step))).toBe(true);
    });
  }
});

describe("the hourly prune finds the leases past their two days by when they were leased (HOR-9299)", () => {
  const NOW = 2_000_000_000_000;
  const DAY = 24 * 3600_000;

  /**
   * Leases of every state, a third past the two days kept, of jobs open, waiting on the box's audit, proven or gone;
   * `index` false: D1 as before migration 0045, without the leases' index by `leased` (0046's `player_leases_prune`,
   * which replaced it).
   */
  function fixture(index: boolean) {
    const { d1, db } = fakeD1();
    if (!index) db.exec('DROP INDEX player_leases_prune');
    let seed = 45;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const job = db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, at) VALUES (?, 'a1', 0, 'softcore', 'b', 'd', 0, '[]', 0, ?, ?)");
    for (let i = 0; i < 300; i++) job.run(`j${i}`, pick(['open', 'audit', 'audit-after', 'refuse-after', 'proven', 'proven', 'box'] as const), NOW - random() * DAY);
    const lease = db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES (?, ?, 'a2', 0, 'n', ?, ?, ?)");
    for (let i = 0; i < 1500; i++) {
      const leased = NOW - random() * 3 * DAY;
      // Some of jobs whose rows are gone.
      lease.run(`l${i}`, `j${Math.floor(random() * 360)}`, leased, leased + 600_000, pick(['out', 'back', 'back', 'lapsed', 'dropped'] as const));
    }
    return { env: { DB: d1 } as unknown as Parameters<typeof sweepPlayerReplays>[0], db, d1 };
  }
  const leases = (db: Db) => (db.prepare('SELECT lease FROM player_leases ORDER BY lease').all() as { lease: string }[]).map((r) => r.lease);

  it('leaves the same leases as the prune that read every lease', async () => {
    const before = fixture(false);
    const after = fixture(true);
    expect(leases(after.db)).toEqual(leases(before.db));
    await sweepPlayerReplays(before.env, NOW);
    await sweepPlayerReplays(after.env, NOW);
    expect(leases(after.db)).toEqual(leases(before.db));
    // Some went, and an old lease still out, or of a job still open or waiting on the box, stayed.
    expect(leases(after.db).length).toBeLessThan(1500);
    expect(after.db.prepare("SELECT COUNT(*) AS n FROM player_leases l WHERE l.leased < ?1 AND (l.state = 'out' OR EXISTS (SELECT 1 FROM player_jobs j WHERE j.job = l.job AND j.state IN ('open', 'audit', 'audit-after', 'refuse-after')))").get(NOW - 2 * DAY)).not.toEqual({ n: 0 });
  });

  it("reads the leases by when they were leased, never the whole table", async () => {
    const { env, db, d1 } = fixture(true);
    const seen = statements(d1);
    await sweepPlayerReplays(env, NOW);
    const prune = seen.find((s) => s.sql.startsWith('DELETE FROM player_leases WHERE lease IN'))!;
    const plan = planOf(db, prune.sql, prune.args);
    // Each lease's state and job from the index (0046), never its row (13 Dec, live: the old leases of jobs still being
    // audited walked again each round, row by row).
    expect(plan.filter((step) => /\b(SCAN|SEARCH) l\b/.test(step))).toEqual(['SEARCH l USING COVERING INDEX player_leases_prune (leased<?)']);
    // As it was: the whole table.
    db.exec('DROP INDEX player_leases_prune');
    expect(planOf(db, prune.sql, prune.args)).toContain('SCAN l');
  });
});
