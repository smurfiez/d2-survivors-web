// D1's "overloaded" refusals tried again (HOR-7539, d1Retry.ts), and the session read with its account in one
// statement: the load test's sign-up burst put D1 past what one database takes, and every refusal was a 500.
import { describe, expect, it, vi } from 'vitest';
import { OVERLOADED, RETRY_MS, d1Of, overloadRetried, overloadRetrying, withOverloadRetries } from '../src/d1Retry.ts';
import { fakeD1 } from './bindings.ts';
import { signIn, testServer } from './fakes.ts';

const overloaded = () => new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window');

/** A D1 whose next `fails` statements or batches are refused as overloaded (or with `error`). */
function flaky(fails: number, error = overloaded) {
  const { d1, db } = fakeD1();
  let left = fails;
  const sent: string[] = [];
  const refuse = () => {
    if (left > 0) {
      left--;
      throw error();
    }
  };
  const wrap = (statement: any): any => ({
    bind: (...v: unknown[]) => wrap(statement.bind(...v)),
    first: async (...a: unknown[]) => (refuse(), sent.push(statement.sql), statement.first(...a)),
    all: async () => (refuse(), sent.push(statement.sql), statement.all()),
    run: async () => (refuse(), sent.push(statement.sql), statement.run()),
    real: statement,
  });
  const fake = {
    prepare: (sql: string) => wrap(d1.prepare(sql)),
    batch: async (statements: any[]) => {
      refuse();
      return d1.batch(statements.map((s) => s.real ?? s));
    },
  } as unknown as D1Database;
  return { fake, db, sent, left: () => left };
}

describe("D1's overloaded refusals (HOR-7539)", () => {
  it('knows the refusals D1 gives when busy, and nothing else', () => {
    expect(OVERLOADED.test(overloaded().message)).toBe(true);
    expect(OVERLOADED.test('D1_ERROR: D1 DB is overloaded. Requests queued for too long.')).toBe(true);
    expect(OVERLOADED.test('D1_ERROR: UNIQUE constraint failed: accounts.address')).toBe(false);
    expect(OVERLOADED.test('Network connection lost.')).toBe(false);
  });

  it('tries a statement again after jittered waits while D1 is overloaded, and answers it', async () => {
    const d = flaky(2);
    const waits: number[] = [];
    const db = overloadRetrying(d.fake, async (ms) => void waits.push(ms));
    expect(await db.prepare('SELECT 1 AS one').first()).toEqual({ one: 1 });
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThanOrEqual(RETRY_MS[0] / 2);
    expect(waits[0]).toBeLessThanOrEqual(RETRY_MS[0] * 1.5);
    expect(waits[1]).toBeGreaterThanOrEqual(RETRY_MS[1] / 2);
  });

  it('gives up after its last try, with D1\'s own error', async () => {
    const d = flaky(RETRY_MS.length + 1);
    const db = overloadRetrying(d.fake, async () => undefined);
    await expect(db.prepare('SELECT 1').first()).rejects.toThrow(/overloaded/);
    expect(d.left()).toBe(0);
  });

  it('sends any other error on at once, untried again', async () => {
    const d = flaky(1, () => new Error('D1_ERROR: UNIQUE constraint failed: accounts.address'));
    const wait = vi.fn(async () => undefined);
    const db = overloadRetrying(d.fake, wait);
    await expect(db.prepare('SELECT 1').run()).rejects.toThrow(/UNIQUE/);
    expect(wait).not.toHaveBeenCalled();
  });

  it('tries a batch again whole, with its own statements', async () => {
    const d = flaky(1);
    const db = overloadRetrying(d.fake, async () => undefined);
    const results = await db.batch([db.prepare("INSERT INTO limits (key, window, n) VALUES ('k', 1, 1) RETURNING n"), db.prepare('SELECT COUNT(*) AS n FROM limits')]);
    expect(results.map((r) => r.results)).toEqual([[{ n: 1 }], [{ n: 1 }]]);
    expect(d.db.prepare('SELECT COUNT(*) AS n FROM limits').get()).toEqual({ n: 1 });
  });

  it('wraps an env once, the same object each time, keeping what is keyed by its D1', () => {
    const { d1 } = fakeD1();
    const env = { DB: d1, ENVIRONMENT: 'staging' };
    const once = withOverloadRetries(env);
    expect(withOverloadRetries(env)).toBe(once);
    expect(withOverloadRetries(once)).toBe(once);
    expect(once.DB).not.toBe(d1);
    // What's cached by database (the shut switch, the answers' counts, the replay dials) finds one key either way.
    expect(d1Of(once.DB)).toBe(d1);
    expect(d1Of(d1)).toBe(d1);
    expect(withOverloadRetries({ ...env }).DB).toBe(once.DB);
    // Its other values are env's as they are, a change after it was wrapped too.
    env.ENVIRONMENT = 'live';
    expect(once.ENVIRONMENT).toBe('live');
  });

  it('a whole call goes through: retried work returns its value', async () => {
    let n = 0;
    expect(await overloadRetried(async () => (n++ < 1 ? Promise.reject(overloaded()) : 'done'), async () => undefined)).toBe('done');
  });
});

describe('a call reads its session and account in one statement (HOR-7539)', () => {
  it('signs in, plays, and is refused once signed out, a D1 statement fewer a call', async () => {
    const server = testServer();
    const { body } = await signIn(server, 'player@example.com', { session: 'bearer', name: 'Akara' });
    const auth = { authorization: `Bearer ${body.session.token}` };
    const prepare = vi.spyOn(server.env.DB, 'prepare');
    const loaded = await server.call('GET', '/v1/save/softcore', { headers: auth });
    expect(loaded.status).toBe(200);
    const statements = prepare.mock.calls.map(([sql]) => sql as string);
    expect(statements.filter((sql) => /FROM sessions/.test(sql))).toHaveLength(1);
    expect(statements.some((sql) => /^SELECT \* FROM accounts WHERE id/.test(sql))).toBe(false);
    prepare.mockRestore();
    const me = await server.call('GET', '/v1/me', { headers: auth });
    expect(((await me.json()) as { account: { name: string } }).account.name).toBe('Akara');
    // A banned account read with its session is refused as before.
    server.db.prepare("UPDATE accounts SET state = 'banned' WHERE id = ?").run(body.account.id);
    expect((await server.call('GET', '/v1/save/softcore', { headers: auth })).status).toBe(403);
    server.db.prepare("UPDATE accounts SET state = 'active' WHERE id = ?").run(body.account.id);
    expect((await server.call('POST', '/v1/auth/sign-out', { headers: auth })).status).toBe(200);
    expect((await server.call('GET', '/v1/save/softcore', { headers: auth })).status).toBe(401);
  });
});
