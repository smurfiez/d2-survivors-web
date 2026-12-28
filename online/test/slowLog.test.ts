// Shard 0's slow work logged (HOR-9299, slowLog.ts, online/selfhost/stalls.mjs): on 9 Dec, live, shard 0's one thread
// stopped for 5 to 13 s at a time and nothing said what it was doing. A slow D1 statement where D1 is the process's own
// is logged with its SQL, never its values; a slow entry into shard 0 by its name; serve.mjs's probe logs each stall,
// once, as it ends. Nothing under the thresholds, and at most so many lines a minute.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.ts';
import { withOverloadRetries } from '../src/d1Retry.ts';
import { serveShard } from '../src/shards.ts';
import { entry, SLOW_D1_MS, SLOW_ENTRY_MS, SLOW_LINES_A_MINUTE, slowLog, SQL_CHARS, sqlLine } from '../src/slowLog.ts';
// @ts-expect-error: a plain module of serve.mjs's, no types.
import { STALL_LINES_A_MINUTE, stallWatch } from '../selfhost/stalls.mjs';

const KEY = 'shard-key-for-the-tests';
const URLS = 'http://127.0.0.1:9100,http://127.0.0.1:9101';

/** A D1 each of whose statements and batches answers after `delay` ms (the fake clock's), each with `meta`. */
function slowD1(delay: () => number, meta: () => Record<string, unknown> = () => ({})) {
  const ran: string[] = [];
  const wait = () => new Promise((done) => setTimeout(done, delay()));
  const statement = (sql: string): any => ({
    sql,
    bind: () => statement(sql),
    first: async () => (await wait(), ran.push(sql), { meta: 'a column named meta' }),
    all: async () => (await wait(), ran.push(sql), { results: [], success: true, meta: meta() }),
    run: async () => (await wait(), ran.push(sql), { results: [], success: true, meta: meta() }),
    raw: async () => (await wait(), ran.push(sql), []),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: { sql: string }[]) => (await wait(), ran.push(...statements.map((s) => s.sql)), statements.map(() => ({ results: [], success: true, meta: meta() }))),
  } as unknown as D1Database;
  return { db, ran };
}

/** The lines console.log was given while `work` ran, parsed. */
function logged() {
  const lines: Record<string, unknown>[] = [];
  const spy = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
    try {
      lines.push(JSON.parse(String(line)));
    } catch {
      // Not one of ours.
    }
  });
  return { lines, spy };
}

/** `work` run on the fake clock, `ms` of it passing. */
async function after<T>(ms: number, work: () => Promise<T>): Promise<T> {
  const done = work();
  await vi.advanceTimersByTimeAsync(ms);
  return done;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("shard 0's slow D1 statements (HOR-9299)", () => {
  it('logs one at SLOW_D1_MS or more with its SQL on one line, cut, never its values; nothing under it', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.UTC(2026, 11, 9, 14, 0, 0) });
    let delay = SLOW_D1_MS + 312;
    const { db } = slowD1(() => delay);
    const env = withOverloadRetries({ DB: db });
    const { lines } = logged();
    const long = `SELECT job,\n   state FROM player_jobs WHERE account = ?1 AND ${'x = 1 AND '.repeat(40)}y = 2`;
    await after(delay, () => env.DB.prepare(long).bind('a-secret-account-id').all());
    expect(lines).toEqual([{ slowD1: sqlLine(long), op: 'all', ms: SLOW_D1_MS + 312 }]);
    expect(String(lines[0].slowD1).length).toBe(SQL_CHARS + 1);
    expect(JSON.stringify(lines)).not.toContain('a-secret-account-id');
    delay = SLOW_D1_MS - 1;
    await after(delay, () => env.DB.prepare('SELECT 1').first());
    expect(lines).toHaveLength(1);
    // A batch: its first statement's SQL and how many.
    delay = SLOW_D1_MS;
    await after(delay, () => env.DB.batch([env.DB.prepare('DELETE FROM run_actions WHERE run = ?'), env.DB.prepare('SELECT 2')]));
    expect(lines[1]).toEqual({ slowD1: 'DELETE FROM run_actions WHERE run = ?', op: 'batch', statements: 2, ms: SLOW_D1_MS });
  });

  it("logs the rows D1 says a slow statement read and wrote, a batch's summed: a statement queued behind the thread reads few (10 Dec)", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.UTC(2026, 11, 10, 12, 45, 50) });
    let meta: Record<string, unknown> = { rows_read: 37, rows_written: 0, duration: 0.2 };
    const { db } = slowD1(() => 6_028, () => meta);
    const env = withOverloadRetries({ DB: db });
    const { lines } = logged();
    const pick = 'SELECT w.job FROM replay_waiting w WHERE w.build = ?1';
    await after(6_028, () => env.DB.prepare(pick).bind('b').all());
    expect(lines.at(-1)).toEqual({ slowD1: pick, op: 'all', rows: 37, written: 0, ms: 6_028 });
    meta = { rows_read: 2_400_000, rows_written: 12 };
    await after(6_028, () => env.DB.prepare('UPDATE tier_summary SET n = 1').run());
    expect(lines.at(-1)).toEqual({ slowD1: 'UPDATE tier_summary SET n = 1', op: 'run', rows: 2_400_000, written: 12, ms: 6_028 });
    await after(6_028, () => env.DB.batch([env.DB.prepare('DELETE FROM a'), env.DB.prepare('DELETE FROM b')]));
    expect(lines.at(-1)).toEqual({ slowD1: 'DELETE FROM a', op: 'batch', statements: 2, rows: 4_800_000, written: 24, ms: 6_028 });
    // A first's answer is its row and a raw's its rows: no meta of D1's, whatever its columns are called. Nor where D1 says nothing.
    await after(6_028, () => env.DB.prepare('SELECT meta FROM x').first());
    expect(lines.at(-1)).toEqual({ slowD1: 'SELECT meta FROM x', op: 'first', ms: 6_028 });
    await after(6_028, () => env.DB.prepare('SELECT 3').raw());
    expect(lines.at(-1)).toEqual({ slowD1: 'SELECT 3', op: 'raw', ms: 6_028 });
    meta = {};
    await after(6_028, () => env.DB.prepare('SELECT 4').all());
    expect(lines.at(-1)).toEqual({ slowD1: 'SELECT 4', op: 'all', ms: 6_028 });
  });

  it("never times D1 where it's shard 0's over a call (a player shard's env): its wait is shard 0's", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.UTC(2026, 11, 9, 14, 1, 0) });
    const { db } = slowD1(() => 3_000);
    const env = withOverloadRetries({ DB: db, SHARD: '3', SHARDS: '11', SHARD_REMOTE: 'DB,GATE,LB_LIMIT,PLACE_LIMIT' });
    const { lines } = logged();
    await after(3_000, () => env.DB.prepare('SELECT 1').all());
    expect(lines).toEqual([]);
  });

  it('logs at most SLOW_LINES_A_MINUTE lines a minute, and counts the rest on the next', () => {
    let now = Date.UTC(2026, 11, 9, 14, 2, 0);
    const out: string[] = [];
    const note = slowLog(() => now, (line) => out.push(line));
    for (let i = 0; i < SLOW_LINES_A_MINUTE + 5; i++) note('slowD1', `SELECT ${i}`, { op: 'all', ms: 600 });
    expect(out).toHaveLength(SLOW_LINES_A_MINUTE);
    // Another kind has its own lines.
    note('slowEntry', 'shard d1', { ms: 2500 });
    expect(out).toHaveLength(SLOW_LINES_A_MINUTE + 1);
    now += 60_000;
    note('slowD1', 'SELECT again', { op: 'all', ms: 700 });
    expect(JSON.parse(out.at(-1)!)).toEqual({ slowD1: 'SELECT again', op: 'all', ms: 700, dropped: 5 });
    note('slowD1', 'SELECT once more', { op: 'all', ms: 700 });
    expect(JSON.parse(out.at(-1)!)).toEqual({ slowD1: 'SELECT once more', op: 'all', ms: 700 });
  });
});

describe("shard 0's slow entries (HOR-9299)", () => {
  it("logs another shard's call into shard 0 at SLOW_ENTRY_MS or more by its name, its slow statement with it", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.UTC(2026, 11, 9, 14, 3, 0) });
    const { db, ran } = slowD1(() => SLOW_ENTRY_MS + 100);
    const env = { DB: db, SHARD: '0', SHARDS: '2', SHARD_URLS: URLS, SHARD_KEY: KEY };
    const { lines } = logged();
    const request = new Request('http://127.0.0.1:9100/__shard/d1', {
      method: 'POST',
      headers: { 'x-d2s-shard-key': KEY },
      body: JSON.stringify({ op: 'all', sql: 'SELECT * FROM player_jobs', params: ['a-secret'] }),
    });
    const answer = await after(SLOW_ENTRY_MS + 100, () => worker.fetch!(request as never, env as never, { waitUntil() {}, passThroughOnException() {} } as never) as Promise<Response>);
    expect(answer.status).toBe(200);
    expect(ran).toEqual(['SELECT * FROM player_jobs']);
    expect(lines).toEqual([
      { slowD1: 'SELECT * FROM player_jobs', op: 'all', ms: SLOW_ENTRY_MS + 100 },
      { slowEntry: 'shard d1', ms: SLOW_ENTRY_MS + 100 },
    ]);
  });

  it("logs nothing for a player shard's entries, or shard 0's under SLOW_ENTRY_MS", async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.UTC(2026, 11, 9, 14, 4, 0) });
    const { lines } = logged();
    const slow = () => new Promise((done) => setTimeout(done, SLOW_ENTRY_MS * 3));
    await after(SLOW_ENTRY_MS * 3, () => entry({ SHARD: '4' }, () => 'POST /v1/runs/batch', slow));
    await after(SLOW_ENTRY_MS - 1, () => entry({ SHARD: '0' }, () => 'GET /v1/admin/replays', () => new Promise((done) => setTimeout(done, SLOW_ENTRY_MS - 1))));
    expect(lines).toEqual([]);
    // An unsharded server's one process is shard 0.
    await after(SLOW_ENTRY_MS, () => entry({}, () => 'GET /v1/admin/replays', () => new Promise((done) => setTimeout(done, SLOW_ENTRY_MS))));
    expect(lines).toEqual([{ slowEntry: 'GET /v1/admin/replays', ms: SLOW_ENTRY_MS }]);
  });

  it("answers serve.mjs's probe on the shards' own path, its key asked, and never counts it as an answer", async () => {
    const env = { DB: slowD1(() => 0).db, SHARD: '1', SHARDS: '2', SHARD_URLS: URLS, SHARD_KEY: KEY };
    const ping = (key?: string) => serveShard(new Request('http://127.0.0.1:9101/__shard/ping', { headers: key ? { 'x-d2s-shard-key': key } : {} }), env as never);
    const answered = await ping(KEY);
    expect(answered.status).toBe(200);
    expect(await answered.json()).toEqual({ ok: true, shard: 1 });
    expect((await ping()).status).toBe(403);
  });
});

describe("serve.mjs's probe of each shard (HOR-9299, stalls.mjs)", () => {
  it('logs a stall once, as the shard answers again, from its first unanswered probe; nothing for a shard that answers', () => {
    const out: string[] = [];
    const watch = stallWatch((line: string) => out.push(line));
    const t = Date.UTC(2026, 11, 9, 14, 23, 57, 400);
    watch.answered(5, t);
    watch.missed(0, t);
    watch.missed(0, t + 1_000);
    expect(out).toEqual([]);
    watch.answered(0, t + 5_800);
    expect(out.map((l) => JSON.parse(l))).toEqual([{ stall: 0, s: 5.8, at: '2026-12-09T14:23:57.400Z' }]);
    watch.answered(0, t + 6_800);
    expect(out).toHaveLength(1);
  });

  it('logs at most STALL_LINES_A_MINUTE stalls a minute, the rest counted on the next', () => {
    const out: string[] = [];
    const watch = stallWatch((line: string) => out.push(line));
    let t = Date.UTC(2026, 11, 9, 15, 0, 0);
    for (let i = 0; i < STALL_LINES_A_MINUTE + 3; i++) {
      watch.missed(i % 11, t);
      watch.answered(i % 11, t + 1_200);
      t += 1_000;
    }
    expect(out).toHaveLength(STALL_LINES_A_MINUTE);
    t = Date.UTC(2026, 11, 9, 15, 1, 0);
    watch.missed(2, t);
    watch.answered(2, t + 2_000);
    expect(JSON.parse(out.at(-1)!)).toEqual({ stall: 2, s: 2, at: '2026-12-09T15:01:00.000Z', dropped: 3 });
  });
});
