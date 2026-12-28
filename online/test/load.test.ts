// The load test's way in on staging (HOR-7539, tools/online-load.ts): many accounts answered their codes
// (`smoke+load<n>@`), the boards read past the network address's limit, and runs marked so their ends ask for no
// replay; each by the smoke key alone, and none of it anywhere but staging.
import { describe, expect, it } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { fakeBucket, fakeQueue, fakeRateLimit, fakeTables, testServer } from './fakes.ts';

const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };
const LOAD = { ...SMOKE, 'x-d2s-load': '1' };
const json = async (response: Response) => (await response.json()) as Record<string, any>;

/** A server that samples every run for a replay, so a run that asks for none shows. */
function server(overrides: Record<string, unknown> = {}) {
  const queue = fakeQueue();
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', ...overrides });
  return Object.assign(s, { queue });
}

/** A load account signed in with the smoke key, its bearer token's header. */
async function loadAccount(s: ReturnType<typeof server>, n: number) {
  const address = `smoke+load${n}@d2survivors.example`;
  const asked = await json(await s.call('POST', '/v1/auth/email/code', { body: { address }, headers: SMOKE }));
  expect(asked).toMatchObject({ sent: false, code: expect.stringMatching(/^\d{6}$/) });
  const signed = await s.call('POST', '/v1/auth/email/verify', { body: { address, code: asked.code, attempt: asked.attempt, session: 'bearer', name: `Load${'abcdefghij'[n]}` } });
  expect(signed.status).toBe(200);
  const body = await json(signed);
  return { id: body.account.id as string, auth: { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' } };
}

/** A Normal run of 30 still ticks, quit: its id. `headers` go with its start. */
async function quitRun(s: ReturnType<typeof server>, auth: Record<string, string>, headers: Record<string, string>) {
  const loaded = await json(await s.call('GET', '/v1/save/softcore', { headers: auth }));
  const started = await s.call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...headers }, body: { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: loaded.version, hash: loaded.hash } });
  expect(started.status).toBe(200);
  const t = await json(started);
  s.advance(1500);
  const hash = await saveHash(loaded.save);
  const turns = Buffer.from([0x80 | 29]).toString('base64');
  const batch = { run: t.run, n: 1, prev: t.chain, ticks: 30, count: 30, act: 1, turns, log: null, sum: 0x1234, paused: 0, loading: 0, events: [], patch: { base: hash, ops: [] }, hash, end: 'quit' };
  const ended = await json(await s.call('POST', '/v1/run/softcore/batch', { headers: auth, body: batch }));
  expect(ended.ended?.reason).toBe('quit');
  return t.run as string;
}

describe('the load test on staging (HOR-7539)', () => {
  it("answers each load address its code, sending nothing, and makes each its own account", async () => {
    const s = server();
    const a = await loadAccount(s, 1);
    const b = await loadAccount(s, 2);
    expect(a.id).not.toBe(b.id);
    expect(s.sent).toHaveLength(0);
    expect(s.turnstile).not.toHaveBeenCalled();
  });

  it('sends a code for real to anything that only looks like one, with the key or not', async () => {
    const s = server();
    for (const address of ['smoke+load@d2survivors.example', 'smoke+loadx1@d2survivors.example', 'smoke+load1234567@d2survivors.example', 'smoke+load1@example.com', 'smoker+load1@d2survivors.example', 'xsmoke+load1@d2survivors.example']) {
      const answer = await json(await s.call('POST', '/v1/auth/email/code', { body: { address }, headers: SMOKE }));
      expect(answer.sent, address).toBe(true);
    }
    const keyless = await json(await s.call('POST', '/v1/auth/email/code', { body: { address: 'smoke+load1@d2survivors.example' } }));
    expect(keyless.error).toBe('turnstile_failed');
  });

  it('marks its runs, whose ends ask for no replay, where an ordinary run is sampled', async () => {
    const s = server();
    const p = await loadAccount(s, 3);
    const load = await quitRun(s, p.auth, LOAD);
    expect(s.queue.sent).toHaveLength(0);
    const plain = await quitRun(s, p.auth, SMOKE);
    expect(s.queue.sent).toHaveLength(1);
    expect(load).not.toBe(plain);
  });

  it('reads the boards past the network address limit with the smoke key alone', async () => {
    const s = server({ LB_LIMIT: fakeRateLimit(2) });
    for (let i = 0; i < 10; i++) expect((await s.call('GET', '/v1/lb/tiers', { headers: SMOKE })).status).toBe(200);
    expect((await s.call('GET', '/v1/lb/tiers')).status).toBe(200);
    expect((await s.call('GET', '/v1/lb/tiers')).status).toBe(200);
    expect((await s.call('GET', '/v1/lb/tiers')).status).toBe(429);
  });

  it('means none of it on live, with the key set and sent', async () => {
    const s = server({ ENVIRONMENT: 'live', LB_LIMIT: fakeRateLimit(2) });
    // A load address is emailed as any other, after Turnstile: no code answered, no account made by the key.
    const asked = await json(await s.call('POST', '/v1/auth/email/code', { body: { address: 'smoke+load1@d2survivors.example' }, headers: LOAD }));
    expect(asked.error).toBe('turnstile_failed');
    const sent = await json(await s.call('POST', '/v1/auth/email/code', { body: { address: 'smoke+load1@d2survivors.example', turnstile: 'pass' }, headers: LOAD }));
    expect(sent).toMatchObject({ sent: true });
    expect(sent.code).toBeUndefined();
    // The boards' limit holds.
    for (let i = 0; i < 2; i++) expect((await s.call('GET', '/v1/lb/tiers', { headers: LOAD })).status).toBe(200);
    expect((await s.call('GET', '/v1/lb/tiers', { headers: LOAD })).status).toBe(429);
    // A run started with the load's headers is an ordinary run: its end is sampled.
    const signed = await json(await s.call('POST', '/v1/auth/email/verify', { body: { address: 'smoke+load1@d2survivors.example', code: s.lastCode(), attempt: s.lastAttempt(), session: 'bearer', name: 'Live' } }));
    await quitRun(s, { authorization: `Bearer ${signed.session.token}`, 'x-d2s-build': 'dev' }, LOAD);
    expect(s.queue.sent).toHaveLength(1);
  });

  it("never puts the smoke's address on the deny list when a load account banned deletes itself", async () => {
    const s = server();
    const p = await loadAccount(s, 4);
    await s.db.prepare("UPDATE accounts SET state = 'banned' WHERE id = ?").run(p.id);
    expect((await s.call('DELETE', '/v1/me', { headers: p.auth })).status).toBe(200);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM denied').get()).toEqual({ n: 0 });
    // The smoke signs in as ever.
    const asked = await json(await s.call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example' }, headers: SMOKE }));
    const signed = await s.call('POST', '/v1/auth/email/verify', { body: { address: 'smoke@d2survivors.example', code: asked.code, attempt: asked.attempt } });
    expect(signed.status).toBe(200);
  });
});
