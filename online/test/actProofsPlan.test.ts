// How the account object's queries read `act_proofs` (HOR-9133): one run's proofs by the table's own key (run, act),
// never by `act_proofs_state_at (state, at)`. HOR-8977 added that index for `refusedLately`, and with no statistics
// SQLite then picked it for every `run = ? AND state = 'proven'`: on 5 Dec each replay verdict read about 800,000 rows,
// every proven act there was, to count one run's, and every request behind it slowed (a lease's `playerJob` from 256 ms
// to 2,357 ms on average, 13 s at most, past the app's 20 s with its other waits: HOR-9127). Every statement in
// replays.ts that names the table is read from the source and planned here, so one written later is held to it too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { FakeStorage } from './bindings.ts';

const KEY = 'sqlite_autoindex_act_proofs_1';
const BY_STATE = 'act_proofs_state_at';
/** A statement that reads one run's proofs, or each of some runs' (a join on the run). */
const BY_RUN = /\brun (=|IN)|= p\.run\b/;

/** Each read or delete of `act_proofs` in replays.ts: from its SELECT or DELETE to where its brackets or its string end. */
function statements(): { line: number; sql: string }[] {
  const source = readFileSync(join(import.meta.dirname, '../src/replays.ts'), 'utf8');
  const out: { line: number; sql: string }[] = [];
  for (const found of source.matchAll(/FROM act_proofs\b/g)) {
    const at = found.index;
    const start = Math.max(source.lastIndexOf('SELECT', at), source.lastIndexOf('DELETE', at));
    let depth = 0;
    let end = at;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === '(') depth++;
      else if (c === ')') {
        if (--depth < 0) break;
      } else if (depth === 0 && (c === '"' || c === '`' || (c === "'" && source[end + 1] === ','))) break;
    }
    out.push({ line: source.slice(0, start).split('\n').length, sql: source.slice(start, end).replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/** The plan's lines for `sql`, an outer row's columns (a run's id) stood in for by a value. */
function plan(sql: SqlStorage, statement: string): string[] {
  const alone = statement.replace(/\b[rj]\.(id|run)\b(?=\s*(AND|\)|$))/g, "'x'").replace(/= [rj]\.(id|run)\b/g, "= 'x'");
  const args = (alone.match(/\?/g) ?? []).map(() => '[]');
  return (sql.exec(`EXPLAIN QUERY PLAN ${alone}`, ...args).toArray() as { detail: string }[]).map((r) => r.detail);
}

describe("act_proofs' query plans (HOR-9133)", () => {
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  const all = statements();

  it('finds the statements in replays.ts', () => {
    expect(all.length).toBeGreaterThanOrEqual(12);
    expect(all.every((s) => /^(SELECT|DELETE)\b/.test(s.sql))).toBe(true);
  });

  it("one run's proofs are read by the table's key, whatever state they ask for", () => {
    const byRun = all.filter((s) => BY_RUN.test(s.sql));
    expect(byRun.length).toBeGreaterThanOrEqual(10);
    for (const s of byRun) {
      const lines = plan(sql, s.sql).filter((l) => /act_proofs|\bp\b/.test(l));
      expect(lines.join('; '), `replays.ts:${s.line}: ${s.sql}`).toContain(KEY);
      expect(lines.join('; '), `replays.ts:${s.line}: ${s.sql}`).not.toContain(BY_STATE);
    }
  });

  it('the account-wide reads by state and time keep their index (HOR-8977, refusedLately)', () => {
    const byState = all.filter((s) => !BY_RUN.test(s.sql));
    expect(byState.map((s) => s.sql)).toEqual(expect.arrayContaining([expect.stringContaining("WHERE state = 'refused' AND at > ? LIMIT 1")]));
    for (const s of byState) expect(plan(sql, s.sql).join('; '), `replays.ts:${s.line}: ${s.sql}`).toContain(BY_STATE);
  });
});
