// The leaderboard's statistics from running counts (migration 0049_board_stats.sql, boardStats.ts): 14 Dec, live, four
// reads of GET /stats counted Softcore's 3.9M board rows each, and cold the per-day count held shard 0's one thread
// 67-83 s a read. Each test keeps the old statements and holds the new answer to theirs, for every kind of viewer,
// through every write the boards get; the kept counts to a full recount; and the new reads to their indexes.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { BOARD_STATS_RECOUNT, boardStats, boardStatsDrift } from '../src/boardStats.ts';
import { applyReset, undoReset } from '../src/boardReset.ts';
import { fakeD1 } from './fakes.ts';

type Db = DatabaseSync;
const MIGRATIONS = join(import.meta.dirname, '../migrations');
const NOW = Date.UTC(2026, 11, 14, 16, 57);
const MODES = ['softcore', 'hardcore'] as const;
const CLASSES = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'];

/** GET /stats as it was before the counts: every row the viewer sees, counted on each read. */
function oldStats(db: Db, viewer: string, mode: string) {
  const visible = `FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.mode = ?2 AND b.proof != 'checking' AND (b.account = ?1 OR (b.hidden = 0 AND a.state = 'active'))`;
  const all = (sql: string) => db.prepare(sql).all(viewer, mode) as unknown[];
  const classes = all(`SELECT b.class, COUNT(*) AS runs, COUNT(DISTINCT b.account) AS players, MAX(b.tier) AS highest ${visible} GROUP BY b.class`);
  const tierRuns = all(`SELECT b.tier, COUNT(*) AS runs ${visible} GROUP BY b.tier`);
  const days = all(`SELECT date(b.ended / 1000, 'unixepoch') AS day, b.class, COUNT(*) AS runs, MAX(b.tier) AS highest ${visible} GROUP BY day, b.class ORDER BY day`);
  const totals = all(`SELECT COUNT(*) AS runs, COUNT(DISTINCT b.account) AS players ${visible}`)[0] as { runs: number; players: number };
  const daily = new Map<string, { day: string; runs: number; classes: Record<string, unknown> }>();
  for (const d of days as { day: string; class: string; runs: number; highest: number }[]) {
    const day = daily.get(d.day) ?? { day: d.day, runs: 0, classes: {} };
    day.runs += d.runs;
    day.classes[d.class] = { runs: d.runs, highestTier: d.highest, best: {} };
    daily.set(d.day, day);
  }
  return {
    generatedAt: new Date(NOW).toISOString(),
    filter: { board: null, flagged: 'show' },
    totals: { runs: totals?.runs ?? 0, players: totals?.players ?? 0, flagged: 0 },
    boards: { normal: 0, nightmare: 0, hell: 0, tiers: Object.fromEntries((tierRuns as { tier: number; runs: number }[]).map((t) => [String(t.tier), t.runs])) },
    classes: (classes as { class: string; runs: number; players: number; highest: number }[]).map((c) => ({ class: c.class, runs: c.runs, players: c.players, highestTier: c.highest, medianTime: {}, medianLevel: 0 })),
    skills: {},
    passives: {},
    builds: {},
    items: { overall: [], byClass: {} },
    daily: [...daily.values()],
  };
}

/** A seeded random. */
function randomOf(seed: number) {
  let s = seed;
  const random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  return { random, pick: <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] };
}

const STATES = ['active', 'active', 'active', 'active', 'hidden', 'banned'] as const;
const PROOFS = ['proven', 'proven', 'checking', 'refused', 'unchecked'] as const;
// The row's write as boardRows.ts publishRun sends it: a new row, or its proof, hiding and figures again.
const UPSERT = `INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
  ON CONFLICT (id) DO UPDATE SET proof = excluded.proof, hidden = excluded.hidden, row = excluded.row, record = excluded.record, level = excluded.level, xp = excluded.xp, time = excluded.time`;

/** Accounts of every state and runs of every proof, both modes, a few days and tiers; `accounts` of them, `runs` runs. */
function fill(db: Db, seed: number, accounts = 40, runs = 1500) {
  const { random, pick } = randomOf(seed);
  const ids: string[] = [];
  for (let i = 0; i < accounts; i++) {
    ids.push(`a${seed}-${i}`);
    db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)').run(`a${seed}-${i}`, `n${i}`, pick(STATES));
  }
  // A run of an account D1 doesn't hold (deleted, or never made): no one counts it.
  ids.push('nobody');
  const upsert = db.prepare(UPSERT);
  for (let i = 0; i < runs; i++) {
    const a = pick(ids);
    upsert.run(`r${seed}-${i}`, a, `p${a}`, pick(MODES), 1 + Math.floor(random() * 40), pick(CLASSES), 1 + Math.floor(random() * 99), 0, 60 + random() * 900, NOW - Math.floor(random() * 6 * 86400000), pick(PROOFS), random() < 0.1 ? 1 : 0, '{}', '{}');
  }
  return { ids, random, pick };
}

/** The viewers that read differently: no one, each account (every state), one D1 doesn't hold. */
const viewersOf = (ids: string[]) => ['', ...ids, 'nobody', 'stranger'];

async function sameAsBefore(d1: D1Database, db: Db, viewers: string[]) {
  for (const mode of MODES) {
    for (const viewer of viewers) {
      expect(await boardStats({ DB: d1 }, viewer, mode, NOW), `${mode} as ${viewer || 'no one'}`).toEqual(oldStats(db, viewer, mode));
    }
  }
}
const drift = (db: Db) => boardStatsDrift((sql) => db.prepare(sql).all() as Record<string, unknown>[]);

describe('GET /stats from running counts (14 Dec, live: 83 s of shard 0 a read)', () => {
  it('answers what counting every row answered, for every kind of viewer', async () => {
    const { d1, db } = fakeD1();
    const { ids } = fill(db, 1);
    expect(drift(db)).toEqual([]);
    await sameAsBefore(d1, db, viewersOf(ids));
  });

  it('keeps every count exact through every write the boards and accounts get', async () => {
    const { d1, db } = fakeD1();
    const { ids, random, pick } = fill(db, 2, 30, 900);
    const rows = () => (db.prepare('SELECT id FROM board_runs').all() as { id: string }[]).map((r) => r.id);
    let next = 0;
    const steps: [string, () => Promise<void> | void][] = [
      // A run lands, or its row is written again: a proof, a hiding, its figures (boardRows.ts publishRun).
      ['lands', () => void db.prepare(UPSERT).run(`new${next++}`, pick(ids), 'p', pick(MODES), 1 + Math.floor(random() * 40), pick(CLASSES), 9, 0, 100, NOW - Math.floor(random() * 3 * 86400000), pick(PROOFS), random() < 0.2 ? 1 : 0, '{}', '{}')],
      ['proof changes', () => void db.prepare(UPSERT).run(pick(rows()), 'x', 'p', 'softcore', 1, 'amazon', 9, 0, 50 + random() * 100, 0, pick(PROOFS), random() < 0.3 ? 1 : 0, '{"accepted":1}', '{}')],
      ['hidden or shown', () => void db.prepare('UPDATE board_runs SET hidden = 1 - hidden WHERE id = ?').run(pick(rows()))],
      ['re-drafted', () => void db.prepare('UPDATE board_runs SET tier = ?, class = ?, ended = ? WHERE id = ?').run(1 + Math.floor(random() * 40), pick(CLASSES), NOW - Math.floor(random() * 86400000), pick(rows()))],
      ['taken off', () => void db.prepare('DELETE FROM board_runs WHERE id = ?1').run(pick(rows()))],
      ['logs swept', () => void db.prepare('UPDATE board_runs SET logs_gone = 1 WHERE id = ?').run(pick(rows()))],
      // An account hidden, banned, unbanned, shown again (moderation.ts setState, replays.ts' hides).
      ['account state', () => void db.prepare('UPDATE accounts SET state = ?1, auth_v = auth_v + 1 WHERE id = ?2').run(pick(STATES), pick(ids))],
      ['account hidden by its replay', () => void db.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?1 AND state = 'active'").run(pick(ids))],
      // An account deleted (accounts.ts): its runs, then itself; or itself first.
      [
        'account deleted',
        () => {
          const a = pick(ids);
          db.prepare('DELETE FROM board_runs WHERE account = ?1').run(a);
          db.prepare('DELETE FROM accounts WHERE id = ?1').run(a);
        },
      ],
      ['account deleted before its runs', () => void db.prepare('DELETE FROM accounts WHERE id = ?1').run(pick(ids))],
      // An account made once its runs are there (a restore).
      [
        'account made',
        () => {
          const a = `late${next++}`;
          db.prepare(UPSERT).run(`r-${a}`, a, 'p', pick(MODES), 3, pick(CLASSES), 9, 0, 100, NOW, 'proven', 0, '{}', '{}');
          db.prepare("INSERT INTO accounts (id, name, created, state) VALUES (?, 'late', 0, 'active')").run(a);
          ids.push(a);
        },
      ],
    ];
    for (let i = 0; i < 400; i++) {
      const [what, step] = pick(steps);
      await step();
      if (i % 25 === 0) expect(drift(db), `after ${what}, step ${i}`).toEqual([]);
    }
    expect(drift(db)).toEqual([]);
    await sameAsBefore(d1, db, viewersOf(ids));
  });

  it('keeps them exact through a board reset and its undo (boardReset.ts)', async () => {
    const { d1, db } = fakeD1();
    const { ids } = fill(db, 3);
    await applyReset({ DB: d1 }, 20, NOW, { actor: 'test', reason: 'test' });
    expect(drift(db)).toEqual([]);
    await sameAsBefore(d1, db, viewersOf(ids));
    // A clear past the reset written again meanwhile: the undo puts the archived row back over it.
    const back = db
      .prepare("SELECT r.id, r.account, r.mode, r.class FROM board_runs_reset r JOIN accounts a ON a.id = r.account WHERE a.state = 'active' AND r.proof != 'checking' AND r.hidden = 0 LIMIT 1")
      .get() as { id: string; account: string; mode: string; class: string };
    db.prepare(UPSERT).run(back.id, back.account, 'p', back.mode, 25, back.class, 9, 0, 100, NOW, 'proven', 0, '{}', '{}');
    await undoReset({ DB: d1 }, NOW, NOW, { actor: 'test', reason: 'test' });
    expect(drift(db)).toEqual([]);
    await sameAsBefore(d1, db, viewersOf(ids));
  });

  it('fills the counts from the rows there as the migration runs', async () => {
    // D1 as live's before 0049: every migration before it, then the boards' rows, then 0049.
    const db = new DatabaseSync(':memory:');
    const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort();
    const at = files.indexOf('0049_board_stats.sql');
    expect(at).toBeGreaterThan(0);
    for (const file of files.slice(0, at)) db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
    const { ids } = fill(db, 4, 60, 3000);
    for (const file of files.slice(at)) db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
    expect(drift(db)).toEqual([]);
    expect((db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'board_stat_seen'").get() as { n: number }).n).toBe(0);
    const { d1 } = fakeD1();
    // The answers off this database, through the same fake D1 statements.
    const onDb = { prepare: (sql: string) => ({ bind: (...args: unknown[]) => ({ all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }), first: async () => db.prepare(sql).get(...(args as never[])) ?? null }) }), batch: async (list: { all: () => Promise<unknown> }[]) => Promise.all(list.map((s) => s.all())) } as unknown as D1Database;
    void d1;
    await sameAsBefore(onDb, db, viewersOf(ids));
  });

  it('reads no row of the boards but the viewer’s own, by her account', async () => {
    const { d1, db } = fakeD1();
    fill(db, 5);
    const sent: string[] = [];
    const prepare = d1.prepare.bind(d1);
    (d1 as { prepare: (sql: string) => D1PreparedStatement }).prepare = (sql: string) => (sent.push(sql), prepare(sql));
    await boardStats({ DB: d1 }, 'a5-1', 'softcore', NOW);
    expect(sent.length).toBeGreaterThan(0);
    for (const sql of sent) {
      const plan = (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
      for (const step of plan.filter((d) => /board_runs\b| b\b| b /.test(d) && /^(SCAN|SEARCH)/.test(d))) expect(step, sql).toMatch(/USING INDEX board_runs_account \(account=\?\)/);
      for (const step of plan) expect(step, sql).not.toMatch(/^SCAN (board_runs|b)\b/);
    }
    // And the trigger that moves an account's rows reads them by her account too.
    const trigger = (db.prepare("SELECT sql FROM sqlite_master WHERE name = 'board_stat_account_state'").get() as { sql: string }).sql;
    expect(trigger).toMatch(/INDEXED BY board_runs_account/);
  });

  it('no code writes board_runs with OR REPLACE, which would delete a row past its trigger', () => {
    const src = join(import.meta.dirname, '../src');
    for (const file of readdirSync(src).filter((f) => f.endsWith('.ts'))) {
      expect(readFileSync(join(src, file), 'utf8'), file).not.toMatch(/(OR\s+REPLACE|REPLACE)\s+INTO\s+(board_runs|accounts)\b/i);
    }
  });

  it('recounts every table it keeps', () => {
    expect(Object.keys(BOARD_STATS_RECOUNT).sort()).toEqual(['board_stat_accounts', 'board_stat_classes', 'board_stat_day_tiers', 'board_stat_days', 'board_stat_modes', 'board_stat_players', 'board_stat_tier_runs', 'board_stat_tiers']);
  });
});
