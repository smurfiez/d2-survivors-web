// The flagged list's all-time tallies (migration 0051_moderation_flags.sql): 13-14 Dec, live, each look at
// GET /v1/admin/flagged read every flag's line of the log, ~1.6M rows and up to 1.2 s of shard 0's one thread. The list
// keeps its answer: held here to the old statement, through lines written and swept, and filled as the migration runs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { FLAGS, flaggedNow, sweepModeration, MODERATION_KEPT_MS } from '../src/moderation.ts';
import { fakeD1 } from './fakes.ts';

const NOW = Date.UTC(2026, 11, 14, 17);
const DAY = 86_400_000;

/** The list as it was: the log's flags counted on each look. */
function oldFlagged(db: DatabaseSync, since: number, limit: number) {
  const kinds = FLAGS.map((_, i) => `?${i + 3}`).join(', ');
  const rows = db
    .prepare(
      `SELECT m.account, a.name, a.state, COUNT(*) AS total,
       SUM(m.action = 'flag') AS flags, SUM(m.action = 'replay-error') AS errors, SUM(m.action = 'silent-end') AS silent, SUM(m.action = 'refused') AS refused,
       SUM(m.action = 'speed') AS speed, SUM(m.action = 'modified') AS modified, SUM(m.action IN ('canary', 'player-apart', 'player-audit')) AS canaries, MAX(m.id) AS last
     FROM moderation m JOIN accounts a ON a.id = m.account
     WHERE m.at >= ?1 AND ((m.actor = 'replays' AND m.action IN (${kinds})) OR (m.actor = 'runs' AND m.action = 'speed'))
     GROUP BY m.account ORDER BY last DESC LIMIT ?2`,
    )
    .all(since, limit, ...FLAGS) as Record<string, unknown>[];
  return rows.map(({ last, ...r }) => ({ ...r, last }));
}

/** Accounts and a log of every kind of line: the replays' flags, speed stops, a moderator's acts, lines with no account. */
function fill(db: DatabaseSync, seed: number, lines = 3000) {
  let s = seed;
  const random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  for (let i = 0; i < 30; i++) db.prepare("INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, 'active')").run(`a${i}`, `n${i}`);
  const kinds: [string, string][] = [...FLAGS.map((f) => ['replays', f] as [string, string]), ['runs', 'speed'], ['replays', 'held'], ['runs', 'gapped'], ['your-name', 'ban'], ['your-name', 'flag'], ['server', 'unpressed']];
  const line = db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < lines; i++) {
    const [actor, action] = pick(kinds);
    line.run(NOW - Math.floor(random() * 800 * DAY), actor, action, random() < 0.05 ? null : random() < 0.03 ? 'gone' : `a${Math.floor(random() * 30)}`, 'softcore', 'r', 'why');
  }
}

const answer = async (d1: D1Database, days?: number, limit = 500) =>
  (await flaggedNow({ DB: d1 } as never, new URL(`https://x/flagged?limit=${limit}${days ? `&days=${days}` : ''}`), NOW)).accounts.map(({ lastFlag: _l, moderatorLast: _m, ...r }) => r);

describe('the flagged list from kept tallies (13-14 Dec, live: 1.6M rows a look)', () => {
  it('answers what counting the log answered, all time and in a window', async () => {
    const { d1, db } = fakeD1();
    fill(db, 1);
    const strip = (rows: Record<string, unknown>[]) => rows.map(({ last: _, ...r }) => r);
    expect(await answer(d1)).toEqual(strip(oldFlagged(db, 0, 500)));
    expect(await answer(d1, undefined, 7)).toEqual(strip(oldFlagged(db, 0, 7)));
    expect(await answer(d1, 30)).toEqual(strip(oldFlagged(db, NOW - 30 * DAY, 500)));
  });

  it('keeps them through the lines swept past two years', async () => {
    const { d1, db } = fakeD1();
    fill(db, 2);
    await sweepModeration({ DB: d1 } as never, NOW);
    expect(db.prepare('SELECT COUNT(*) AS n FROM moderation WHERE at < ?').get(NOW - MODERATION_KEPT_MS)).toEqual({ n: 0 });
    const kept = db.prepare('SELECT account, total, flags, errors, silent, refused, speed, modified, canaries, last FROM moderation_flags ORDER BY last DESC').all();
    const recount = db
      .prepare(
        `SELECT m.account, COUNT(*) AS total, SUM(m.action = 'flag') AS flags, SUM(m.action = 'replay-error') AS errors, SUM(m.action = 'silent-end') AS silent, SUM(m.action = 'refused') AS refused,
           SUM(m.action = 'speed') AS speed, SUM(m.action = 'modified') AS modified, SUM(m.action IN ('canary', 'player-apart', 'player-audit')) AS canaries, MAX(m.id) AS last
         FROM moderation m WHERE m.account IS NOT NULL AND ((m.actor = 'replays' AND m.action IN (${FLAGS.map(() => '?').join(', ')})) OR (m.actor = 'runs' AND m.action = 'speed'))
         GROUP BY m.account ORDER BY last DESC`,
      )
      .all(...FLAGS);
    expect(kept).toEqual(recount);
    expect(await answer(d1)).toEqual(oldFlagged(db, 0, 500).map(({ last: _, ...r }) => r));
  });

  it('fills them from the log there as the migration runs', () => {
    const db = new DatabaseSync(':memory:');
    const dir = join(import.meta.dirname, '../migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    const at = files.indexOf('0051_moderation_flags.sql');
    for (const f of files.slice(0, at)) db.exec(readFileSync(join(dir, f), 'utf8'));
    fill(db, 3);
    for (const f of files.slice(at)) db.exec(readFileSync(join(dir, f), 'utf8'));
    const kept = db.prepare('SELECT f.account, a.name, a.state, f.total, f.flags, f.errors, f.silent, f.refused, f.speed, f.modified, f.canaries, f.last FROM moderation_flags f JOIN accounts a ON a.id = f.account ORDER BY f.last DESC').all();
    expect(kept).toEqual(oldFlagged(db, 0, 10_000));
  });

  it('counts the very flags the code counts', () => {
    const sql = readFileSync(join(import.meta.dirname, '../migrations/0051_moderation_flags.sql'), 'utf8');
    const lists = [...sql.matchAll(/action IN \(((?:'[\w-]+', )+'[\w-]+')\)/g)].map((m) => m[1]).filter((l) => l.includes("'flag'"));
    expect(lists.length).toBe(4);
    for (const list of lists) expect(list).toBe(FLAGS.map((f) => `'${f}'`).join(', '));
  });
});
