// The box's server over several processes (shards.ts, deploy/selfhost.md "Several cores"): a shard's env reaches D1, the
// gate and the limits at shard 0, and each account object in the one shard that owns it, over the shards' internal
// calls; a real player's calls give the same answers through it; the internal calls refuse a stranger and an object
// another shard owns. Two shards here, served in one test process: shard 1 the player's, shard 0 the home.
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env.ts';
import { handle } from '../src/index.ts';
import { withOverloadRetries } from '../src/d1Retry.ts';
import { isShardCall, serveShard, shardOf, withShards } from '../src/shards.ts';
import { testServer } from './fakes.ts';

const KEY = 'shard-key-for-the-tests';
const URLS = 'http://127.0.0.1:9100,http://127.0.0.1:9101,http://127.0.0.1:9102';

/** Three shards over one test server's bindings: the home (0) has D1, the gate and the limits; 1 and 2 the objects. */
function sharded() {
  const server = testServer();
  const base = server.env;
  // The fakes' ids are their names: idFromString is idFromName.
  const accounts = Object.assign(Object.create(null), base.ACCOUNTS, { idFromString: (id: string) => base.ACCOUNTS.idFromName(id) }) as DurableObjectNamespace;
  const served: Record<string, number> = {};
  const owners: string[] = [];
  const envs: Env[] = [0, 1, 2].map((k) => ({
    ...base,
    ACCOUNTS: accounts,
    SHARD: String(k),
    SHARDS: '3',
    SHARD_URLS: URLS,
    SHARD_KEY: KEY,
    ...(k > 0 && { DB: undefined as never, GATE: undefined, LB_LIMIT: undefined, PLACE_LIMIT: undefined, SHARD_REMOTE: 'DB,GATE,LB_LIMIT,PLACE_LIMIT' }),
  }));
  const fetcher = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const k = URLS.split(',').indexOf(url.origin);
    const request = new Request(input, init);
    served[`${k}${url.pathname}`] = (served[`${k}${url.pathname}`] ?? 0) + 1;
    if (url.pathname === '/__shard/do' && request.headers.get('x-d2s-shard-id')) owners.push(`${k}:${request.headers.get('x-d2s-shard-id')}`);
    expect(isShardCall(request, envs[k])).toBe(true);
    return serveShard(request, (k === 0 ? withOverloadRetries(envs[k]) : envs[k]) as never);
  };
  const views = envs.map((env) => withShards(env, fetcher));
  let now = Date.UTC(2026, 10, 25, 12, 0, 0);
  const call = async (k: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    handle(
      new Request(`https://api-staging.d2survivors.example${path}`, {
        method,
        headers: { 'x-d2s-build': '20261107.1', 'cf-connecting-ip': '203.0.113.7', ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      withOverloadRetries(views[k]),
      (now += 1000),
    );
  return { server, envs, views, served, owners, fetcher, call };
}

describe('the box over several processes (shards.ts)', () => {
  it('spreads ids over shards 1 to n-1, never 0, and keeps one shard where there is one', () => {
    const ids = Array.from({ length: 3000 }, (_, i) => `${i.toString(16).padStart(8, '0')}${'ab'.repeat(28)}`);
    expect(ids.every((id) => shardOf(id, 1) === 0)).toBe(true);
    const counts = [0, 0, 0, 0];
    for (const id of ids) counts[shardOf(id, 4)]++;
    expect(counts[0]).toBe(0);
    for (const n of counts.slice(1)) expect(n).toBeGreaterThan(800);
  });

  it("serves a player whole from shard 1 or 2: D1, the gate and the limits at shard 0's, each object at its owner's", async () => {
    const t = sharded();
    const asked = await t.call(1, 'POST', '/v1/auth/email/code', { address: 'shard@example.com', turnstile: 'pass' });
    expect(asked.status).toBe(202);
    const { attempt } = (await asked.json()) as { attempt: string };
    const code = /(\d{6})/.exec(t.server.sent.at(-1)!.subject)![1];
    const verified = await t.call(2, 'POST', '/v1/auth/email/verify', { address: 'shard@example.com', code, attempt, session: 'bearer', name: 'Sharded' });
    expect(verified.status, await verified.clone().text()).toBe(200);
    const { session, account } = (await verified.json()) as { session: { token: string }; account: { id: string } };
    const auth = { authorization: `Bearer ${session.token}` };
    for (const k of [1, 2]) {
      for (const mode of ['softcore', 'hardcore']) {
        const save = await t.call(k, 'GET', `/v1/save/${mode}`, undefined, auth);
        expect(save.status).toBe(200);
      }
    }
    const place = await t.call(1, 'POST', '/v1/place', {}, auth);
    expect(place.status).toBe(200);
    // D1 and the gate were reached at shard 0, never elsewhere; D1 holds the account.
    expect(t.served['0/__shard/d1']).toBeGreaterThan(3);
    expect(Object.keys(t.served).filter((k) => k.endsWith('/d1') && !k.startsWith('0/'))).toEqual([]);
    expect(t.served['0/__shard/do']).toBeGreaterThan(0);
    expect(t.server.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE id = ?').get(account.id)).toEqual({ n: 1 });
    // Each object reached remotely only at its owner, and every object a shard reached itself was its own.
    for (const owner of t.owners) {
      const [k, id] = [Number(owner.split(':')[0]), owner.slice(owner.indexOf(':') + 1)];
      expect(shardOf(id, 3)).toBe(k);
    }
    const modes = ['softcore', 'hardcore'].map((mode) => shardOf(`${account.id}:${mode}`, 3));
    expect(t.owners.length).toBeGreaterThan(0);
    expect(modes.every((k) => k === 1 || k === 2)).toBe(true);
  });

  it("refuses a caller without the key, and an object another shard owns", async () => {
    const t = sharded();
    const stranger = await serveShard(new Request('http://127.0.0.1:9101/__shard/do', { method: 'POST', body: '{}' }), t.envs[1] as never);
    expect(stranger.status).toBe(403);
    const id = Array.from({ length: 50 }, (_, i) => `acct${i}:softcore`).find((name) => shardOf(name, 3) === 2)!;
    const wrong = await serveShard(
      new Request('http://127.0.0.1:9101/__shard/do', { method: 'POST', body: '{}', headers: { 'x-d2s-shard-key': KEY, 'x-d2s-shard-ns': 'ACCOUNTS', 'x-d2s-shard-id': id } }),
      t.envs[1] as never,
    );
    expect(wrong.status).toBe(421);
    // D1 lives on shard 0 alone.
    const d1 = await serveShard(new Request('http://127.0.0.1:9101/__shard/d1', { method: 'POST', body: '{}', headers: { 'x-d2s-shard-key': KEY } }), t.envs[1] as never);
    expect(d1.status).toBe(404);
  });

  it("gives D1's answers and errors through shard 0 as D1 gives them: first, all, run's changes, batch, a constraint", async () => {
    const t = sharded();
    const db = t.views[1].DB;
    await db.prepare("INSERT INTO settings (key, value) VALUES ('shard-test', ?1)").bind('one').run().catch(() => null);
    const direct = t.server.env.DB;
    const sql = 'SELECT COUNT(*) AS n FROM accounts';
    expect(await db.prepare(sql).first()).toEqual(await direct.prepare(sql).first());
    expect(await db.prepare(sql).first('n')).toEqual(await direct.prepare(sql).first('n'));
    expect((await db.prepare(sql).all()).results).toEqual((await direct.prepare(sql).all()).results);
    const [a, b] = await db.batch([db.prepare(sql), db.prepare('SELECT 1 AS one')]);
    expect(b.results).toEqual([{ one: 1 }]);
    expect(a.results).toEqual((await direct.prepare(sql).all()).results);
    await expect(db.prepare('SELECT * FROM no_such_table').all()).rejects.toThrow(/no_such_table/);
  });

  it('gives up on a shard that never answers (6 Dec): D1 and another shard\'s object fail past the limit, naming the call', async () => {
    const t = sharded();
    const never = () => new Promise<Response>(() => undefined);
    const hung = (input: string, init?: RequestInit) => (new URL(input).pathname.startsWith('/__shard/') ? never() : t.fetcher(input, init));
    const env = withShards({ ...t.envs[1], SHARD_CALL_MS: '30' } as Env, hung);
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (line: string) => warned.push(String(line));
    try {
      await expect(env.DB.prepare('SELECT 1 AS one').first()).rejects.toThrow('shard 0 d1 first: no answer in 0 s');
      const id = env.ACCOUNTS.idFromName('someone');
      await expect(env.ACCOUNTS.get(id).fetch('https://object.internal/', { method: 'POST', body: '{}' })).rejects.toThrow(/^shard \d do ACCOUNTS someone: no answer/);
    } finally {
      console.warn = warn;
    }
    expect(warned.filter((line) => line.startsWith('[deadline] shard '))).toHaveLength(2);
  });

  it('reads an answer whole within the limit, its status and headers kept, a 204 with no body', async () => {
    const t = sharded();
    const answers = (input: string) => Promise.resolve(new URL(input).pathname === '/__shard/do' ? new Response(null, { status: 204, headers: { 'x-kept': 'yes' } }) : new Response('{}'));
    const env = withShards({ ...t.envs[1] } as Env, answers);
    const answer = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('someone')).fetch('https://object.internal/', { method: 'POST', body: '{}' });
    expect([answer.status, answer.headers.get('x-kept'), await answer.text()]).toEqual([204, 'yes', '']);
  });
});
