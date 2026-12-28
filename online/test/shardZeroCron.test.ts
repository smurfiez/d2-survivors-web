// 13 Dec, live, 630 online: shard 0's one thread held 1-5 s at a time, half its stalls in the minute after the
// five-minute cron (migration 0046). The reads that held it, each now by its own index or in slices, with the same answer
// as before: each test keeps the statement as it was, runs it and the new code on the same rows, and holds the new
// one's plan.
import { describe, expect, it } from 'vitest';
import { anyoneTiers } from '../src/boards.ts';
import { measure } from '../src/opsCheck.ts';
import { MADE, playersNow } from '../src/playerReplays.ts';
import { topRuns, TOP_MOST } from '../src/topUse.ts';
import { fakeD1 } from './fakes.ts';

type Db = ReturnType<typeof fakeD1>['db'];
type Env = Parameters<typeof topRuns>[0];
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

const CLASSES = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'] as const;

/**
 * Boards in both modes: 120 accounts (some hidden, some banned), each with many runs of one or two classes over 60
 * tiers, the deeper accounts fewer, every proof, some hidden, times often alike; each run's end its own, so no two runs
 * tie in the boards' order.
 */
function boardsFixture() {
  const { d1, db } = fakeD1();
  let seed = 46;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const account = db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)');
  for (let i = 0; i < 120; i++) account.run(`a${i}`, `Name${i}`, i % 17 === 5 ? 'hidden' : i % 23 === 7 ? 'banned' : 'active');
  const run = db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '{}', '{}')");
  for (let i = 0; i < 6000; i++) {
    const a = Math.floor(random() ** 2 * 120);
    const tier = 1 + Math.floor(random() * Math.max(3, 60 - a / 2));
    const cls = CLASSES[(a + (random() < 0.3 ? 3 : 0)) % 7];
    run.run(`r${i}`, `a${a}`, `pa${a}`, random() < 0.8 ? 'softcore' : 'hardcore', tier, cls, 10 + Math.floor(random() * 3), 60 + Math.floor(random() * 20) * 5, 1_000 + i, pick(['proven', 'proven', 'proven', 'checking', 'refused', 'unchecked'] as const), random() < 0.05 ? 1 : 0);
  }
  return { env: { DB: d1 } as unknown as Env, db, d1 };
}

describe("each class's top 20 walked from the head of its own index (topUse.ts topRuns)", () => {
  /** The top as it was computed: every ranked run of the mode grouped by class and account, then ranked. */
  const BEFORE = `WITH best AS (
       SELECT b.class, b.account, b.rowid AS rid, b.tier, b.time, b.level,
         MIN(printf('%09d%020.9f%03d%016d', 999999999 - b.tier, b.time, b.level, b.ended)) AS k
       FROM board_runs b
       WHERE b.mode = ?1 AND b.proof != 'checking' AND b.hidden = 0 AND +b.proof = 'proven'
         AND b.account IN (SELECT id FROM accounts WHERE state = 'active')
       GROUP BY b.class, b.account
     ), ranked AS (
       SELECT *, ROW_NUMBER() OVER (PARTITION BY class ORDER BY k) AS n FROM best
     )
     SELECT r.class, r.tier, r.time, r.level, t.id, t.player, a.name FROM ranked r
       JOIN board_runs t ON t.rowid = r.rid JOIN accounts a ON a.id = r.account
     WHERE r.n <= ?2 ORDER BY r.class, r.n`;

  for (const page of [1, 7, 60, 500]) {
    it(`ranks the same players' same runs in the same order, a page of ${page} rows`, async () => {
      const { env, db } = boardsFixture();
      for (const mode of ['softcore', 'hardcore'] as const) {
        for (const most of [TOP_MOST, 3]) {
          const before = rows(db, BEFORE, [mode, most]);
          const after = (await topRuns(env, mode, most, page)).sort((a, b) => (a.class < b.class ? -1 : a.class > b.class ? 1 : 0));
          expect(after).toEqual(before);
          expect(before.length).toBeGreaterThan(most);
        }
      }
    });
  }

  it('reads a few pages of a class, never the whole board', async () => {
    const { env, d1 } = boardsFixture();
    const seen = statements(d1);
    await topRuns(env, 'softcore', 3, 7);
    const read = seen.filter((s) => s.sql.includes('INDEXED BY board_runs_top')).length;
    // Seven classes, a page or two and a tier each, against the 6,000 runs the pass read.
    expect(read).toBeLessThan(7 * 4);
  });
});

describe('the tier picker computed a slice of tiers at a time (boards.ts anyoneTiers)', () => {
  /** The picker as it was computed: one pass over the mode's every visible run. */
  const BEFORE = `SELECT t.tier, t.runs, t.players, t.placed, t.time, t.level, t.ended, t.class, t.classes, a.name FROM (
       SELECT b.tier, COUNT(*) AS runs, COUNT(DISTINCT b.account) AS players,
         MIN(printf('%d%020.9f%03d%016d', b.proof != 'proven', b.time, b.level, b.ended)) AS k,
         b.proof = 'proven' AS placed, b.time, b.level, b.ended, b.class, b.account, GROUP_CONCAT(DISTINCT b.class) AS classes
       FROM board_runs b
       WHERE b.mode = ?1 AND b.proof != 'checking' AND b.hidden = 0 AND b.account IN (SELECT id FROM accounts WHERE state = 'active')
       GROUP BY b.tier
     ) t JOIN accounts a ON a.id = t.account ORDER BY t.tier`;

  it('answers as the one pass did, its slices cut along the index or by the picker kept before', async () => {
    const { env, db } = boardsFixture();
    for (const mode of ['softcore', 'hardcore'] as const) {
      const before = rows(db, BEFORE, [mode]);
      for (const size of [1, 50, 333, 100_000]) {
        expect(await anyoneTiers(env, mode, undefined, size)).toEqual(before);
        // Cut by a kept picker, as a refresh does: by the answer itself, and by one from before half the runs.
        expect(await anyoneTiers(env, mode, before as never, size)).toEqual(before);
        expect(await anyoneTiers(env, mode, (before as { runs: number }[]).map((t) => ({ ...t, runs: Math.ceil(t.runs / 2) })) as never, size)).toEqual(before);
      }
      // Kept out of tier order: cut in order all the same.
      expect(await anyoneTiers(env, mode, [...before].reverse() as never, 50)).toEqual(before);
      // A kept picker without the tiers since added: the last slice reaches them.
      expect(await anyoneTiers(env, mode, before.slice(0, 5) as never, 50)).toEqual(before);
    }
  });

  it('reads each slice from the tier index by its tiers, a statement of about the slice size', async () => {
    const { env, db, d1 } = boardsFixture();
    const seen = statements(d1);
    await anyoneTiers(env, 'softcore', undefined, 500);
    const slices = seen.filter((s) => s.sql.includes('GROUP BY b.tier'));
    expect(slices.length).toBeGreaterThan(5);
    for (const s of slices) {
      expect(planOf(db, s.sql, s.args).filter((d) => /^(SCAN|SEARCH) b\b/.test(d))).toEqual(['SEARCH b USING COVERING INDEX board_runs_tiers (mode=? AND tier>? AND tier<?)']);
      const [{ n }] = rows(db, `SELECT COUNT(*) AS n FROM board_runs WHERE mode = ?1 AND tier > ?2 AND tier <= ?3 AND proof != 'checking' AND hidden = 0`, s.args) as { n: number }[];
      // A slice ends with a whole tier: its size and one tier's rows at most.
      expect(n).toBeLessThan(500 + 300);
    }
    for (const s of seen.filter((x) => x.sql.includes('OFFSET'))) {
      expect(planOf(db, s.sql, s.args)).toEqual(['SEARCH board_runs USING COVERING INDEX board_runs_tiers (mode=? AND tier>?)']);
    }
  });
});

describe("the alerts' counts of the moderation log read by who wrote it (opsCheck.ts measure)", () => {
  const NOW = 2_000_000_000_000;

  /** 30 days of the log: the replays' flags most, the server's outside-script notes, the clock's gapped runs. */
  function fixture() {
    const { d1, db } = fakeD1();
    let seed = 13;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const kinds = [
      ['replays', 'flag'],
      ['replays', 'flag'],
      ['replays', 'flag'],
      ['replays', 'refused'],
      ['replays', 'hide-account'],
      ['replays', 'replay-error'],
      ['server', 'unpressed'],
      ['server', 'pressed-running'],
      ['runs', 'gapped'],
      ['runs', 'speed'],
      ['system', 'replay-run'],
      ['your-name', 'unhide-run'],
    ] as const;
    const log = db.prepare("INSERT INTO moderation (at, actor, action, account, mode, reason) VALUES (?, ?, ?, ?, 'softcore', 'r')");
    for (let i = 0; i < 5000; i++) {
      const [actor, action] = kinds[Math.floor(random() * kinds.length)];
      log.run(NOW - Math.floor(random() * 30 * 24 * 3600_000), actor, action, `a${Math.floor(random() * 300)}`);
    }
    return { env: { DB: d1 } as unknown as Parameters<typeof measure>[0], db, d1 };
  }

  it('reads each count by the log index of its actor, with the same answer as without it', async () => {
    const { env, db, d1 } = fixture();
    const seen = statements(d1);
    await measure(env, NOW, undefined, (async () => new Response('{}')) as typeof fetch);
    const counts = seen.filter((s) => /FROM moderation WHERE actor/.test(s.sql));
    // The refusals, the gapped runs, the outside scripts and the saves found missing (HOR-9413).
    expect(counts.length).toBe(4);
    const answers = counts.map((s) => rows(db, s.sql, s.args));
    expect(answers.flat().length).toBeGreaterThan(3);
    for (const s of counts) {
      const plan = planOf(db, s.sql, s.args).filter((d) => /^(SCAN|SEARCH) moderation\b/.test(d));
      expect(plan).toHaveLength(1);
      expect(plan[0]).toMatch(/^SEARCH moderation USING (COVERING )?INDEX moderation_actor \(actor=\? AND action=\? AND at>\?\)$/);
    }
    // The outside scripts' read the whole log by its account index before (13 Dec, live: 461,000 rows each look).
    db.exec('DROP INDEX moderation_actor');
    expect(planOf(db, counts[2].sql, counts[2].args)[0]).toBe('SCAN moderation USING INDEX moderation_account');
    expect(counts.map((s) => rows(db, s.sql, s.args))).toEqual(answers);
  });
});

describe("the owner's view of the players' replays counts the leases by its indexes (playerReplays.ts playersNow)", () => {
  const NOW = 2_000_000_000_000;
  const DAY = 24 * 3600_000;
  /** The leases as the view counted them: one pass over every lease. */
  const BEFORE = "SELECT SUM(state = 'out') AS out, COUNT(DISTINCT CASE WHEN leased >= ?1 THEN player END) AS players, SUM(canary = 1 AND leased >= ?1) AS canaries, SUM(canary = 1 AND leased >= ?1 AND job LIKE ?2) AS made FROM player_leases";

  it('counts the same leases out, players, canaries and made canaries, never reading a lease row', async () => {
    const { d1, db } = fakeD1();
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const lease = db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES (?, ?, ?, ?, 'n', ?, ?, ?)");
    for (let i = 0; i < 2000; i++) {
      const leased = NOW - Math.floor(random() * 3 * DAY);
      const canary = random() < 0.1 ? 1 : 0;
      lease.run(`l${i}`, canary && random() < 0.5 ? `j${i}${MADE}` : `j${i}`, `a${Math.floor(random() * 150)}`, canary, leased, leased + 600_000, ['out', 'back', 'back', 'lapsed', 'dropped'][Math.floor(random() * 5)]);
    }
    const env = { DB: d1 } as unknown as Parameters<typeof playersNow>[0];
    const seen = statements(d1);
    const view = await playersNow(env, NOW);
    const [before] = rows(db, BEFORE, [NOW - DAY, `%${MADE}`]) as { out: number; players: number; canaries: number; made: number }[];
    expect(before.made).toBeGreaterThan(0);
    expect({ out: view.leasesOut, players: view.playersToday, canaries: view.canariesToday, made: view.madeCanariesToday }).toEqual(before);
    const reads = seen.filter((s) => /FROM player_leases\b/.test(s.sql) && !/WHERE player =/.test(s.sql));
    // The day's, bound; and the leases out, by their state's index (bound to nothing, so planned by its text).
    const plans = [...reads.map((s) => [s.sql, s.args] as const), ["SELECT COUNT(*) AS out FROM player_leases WHERE state = 'out'", []] as const]
      .flatMap(([sql, args]) => planOf(db, sql, [...args]))
      .filter((d) => /^(SCAN|SEARCH) player_leases\b/.test(d));
    expect(plans).toHaveLength(2);
    for (const p of plans) expect(p).toMatch(/^SEARCH player_leases USING COVERING INDEX/);
  });
});
