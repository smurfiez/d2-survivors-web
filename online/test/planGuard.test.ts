// The guard on shard 0's reads (planGuard.ts) finds the statements that froze live, and lets their fixes and the
// narrow reads through; every statement it allows is one the code still sends.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALLOWED, broadReads } from './planGuard.ts';

const visible = `FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.mode = ?2 AND b.proof != 'checking' AND (b.account = ?1 OR (b.hidden = 0 AND a.state = 'active'))`;

describe('the plan guard', () => {
  it('finds the reads that froze shard 0', () => {
    // 14 Dec: /stats, 67-83 s a read cold.
    expect(broadReads(`SELECT date(b.ended / 1000, 'unixepoch') AS day, b.class, COUNT(*) AS runs, MAX(b.tier) AS highest ${visible} GROUP BY day, b.class ORDER BY day`)).not.toEqual([]);
    expect(broadReads(`SELECT b.class, COUNT(*) AS runs, COUNT(DISTINCT b.account) AS players, MAX(b.tier) AS highest ${visible} GROUP BY b.class`)).not.toEqual([]);
    // 14 Dec: a verdict's settle read every lease back, by the leases' state (SQLite's pick before 0052's index).
    expect(broadReads("SELECT player, verdict FROM player_leases INDEXED BY player_leases_due WHERE job = ?1 AND canary = 0 AND state = 'back' ORDER BY back")).toEqual(['SEARCH player_leases USING INDEX player_leases_due (state=?)']);
    // 10 Dec: the name search joined every run to its account.
    expect(broadReads(`SELECT b.player, a.name, COUNT(*) AS runs FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.mode = ?2 AND instr(lower(a.name), ?3) > 0 GROUP BY b.player, b.class LIMIT 1000`)).not.toEqual([]);
    // 13 Dec: the alerts' outside scripts read the whole log by its account index.
    expect(broadReads("SELECT account, COUNT(*) AS n FROM moderation NOT INDEXED WHERE action = 'outside-script' AND at > ?1 GROUP BY account")).not.toEqual([]);
  });

  it('lets narrow reads through: a key, a window of time, one board, a working set', () => {
    expect(broadReads("SELECT player, verdict FROM player_leases WHERE job = ?1 AND canary = 0 AND state = 'back' ORDER BY back")).toEqual([]);
    expect(broadReads('SELECT id, tier FROM board_runs WHERE account = ?1')).toEqual([]);
    expect(broadReads('SELECT COUNT(*) AS n FROM moderation WHERE at > ?1')).toEqual([]);
    expect(broadReads('SELECT b.account, b.time FROM board_runs b WHERE b.mode = ?1 AND b.tier = ?2 AND b.class = ?3 AND b.time < ?4')).toEqual([]);
    expect(broadReads("SELECT COUNT(*) AS out FROM player_leases WHERE state = 'out'")).toEqual([]);
    expect(broadReads("SELECT job FROM player_jobs WHERE state = 'open' AND build = ?1 AND data = ?2 ORDER BY ready")).toEqual([]);
    // A table the migrations don't make is not D1's to plan.
    expect(broadReads('SELECT * FROM no_such_table')).toEqual([]);
  });

  it('allows only statements the code still sends, each with why', () => {
    const src = join(import.meta.dirname, '../src');
    const code = readdirSync(src)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => readFileSync(join(src, f), 'utf8'))
      .join('\n')
      .replace(/\s+/g, ' ');
    for (const a of ALLOWED) {
      expect(a.why.length, a.sql).toBeGreaterThan(20);
      // Its text as the code writes it, to its first placeholder or template hole.
      const head = (a.code ?? a.sql).replace(/\s+/g, ' ').split(/\$\{|\?\d/)[0].slice(0, 60);
      expect(code.includes(head), `ALLOWED names a statement no code sends: ${head}`).toBe(true);
    }
  });
});
