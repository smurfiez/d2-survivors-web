// A save lost to its account object's storage (HOR-9413): an object holding no save where R2 holds its backups is
// refused 503 `unavailable`, never given a fresh save, and noted for the `save-missing` alert. A mode never played (a
// brand-new account, a long-standing one's first Hardcore load) still gets its fresh save. Through the Worker's handler
// on fakes.ts.
import { describe, expect, it } from 'vitest';
import { AccountObject, backupsOf } from '../src/account.ts';
import { measure } from '../src/opsCheck.ts';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const DAY = 24 * 3600_000;
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };

async function setUp(address = 'saves@example.com') {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN });
  const { body } = await signIn(server, address, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const id = body.account.id as string;
  const call = async (method: string, path: string, sent?: unknown, headers: Record<string, string> = {}) => {
    const answer = await server.call(method, path, { headers: { ...auth, ...headers }, ...(sent !== undefined && { body: sent }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const admin = async (path: string, sent: Record<string, unknown>) => {
    const answer = await server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', reason: 'the test', ...sent } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  /** A day's play: the save loaded and its gold set (a change). */
  const playDay = async (gold: number) => {
    await call('GET', '/v1/save/softcore');
    await call('POST', '/v1/save/softcore/smoke-gold', { gold }, SMOKE);
  };
  /**
   * The softcore object's storage come back partly restored, as after an outage: its sessions and the account's state
   * there, every save table gone; the object made again on it, its memory gone.
   */
  const loseSave = () => {
    const held = server.accounts.objects.get(`${id}:softcore`)!;
    for (const table of held.storage.tables()) if (!table.startsWith('auth_')) held.storage.db.exec(`DROP TABLE ${table}`);
    restart();
    return held.storage;
  };
  /** The softcore object made again on its storage, its memory gone (a restart, an eviction). */
  const restart = () => {
    const name = `${id}:softcore`;
    const held = server.accounts.objects.get(name)!;
    held.object = new AccountObject({ storage: held.storage, id: { name } } as unknown as DurableObjectState, server.env);
  };
  const missingNotes = () => server.db.prepare("SELECT actor, action, account, mode FROM moderation WHERE action = 'save-missing'").all();
  return { server, runs, id, call, admin, playDay, loseSave, restart, missingNotes };
}

describe('a save missing from its account object (HOR-9413)', () => {
  it('a brand-new account still gets its fresh save, and nothing is noted', async () => {
    const t = await setUp();
    const loaded = await t.call('GET', '/v1/save/softcore');
    expect(loaded.status).toBe(200);
    expect(loaded.body).toMatchObject({ mode: 'softcore', version: 0, save: { gold: 0 } });
    expect(t.missingNotes()).toEqual([]);
  });

  it("a long-standing player's first Hardcore load gets its fresh save: no backup of Hardcore, so no save there was lost", async () => {
    const t = await setUp();
    await t.playDay(100);
    for (let i = 0; i < 10; i++) {
      t.server.advance(DAY);
      await t.playDay(200 + i);
    }
    expect([...t.runs.objects.keys()].some((k) => k.startsWith(backupsOf(t.id, 'softcore')))).toBe(true);
    const hardcore = await t.call('GET', '/v1/save/hardcore');
    expect(hardcore.status).toBe(200);
    expect(hardcore.body).toMatchObject({ mode: 'hardcore', version: 0, save: { gold: 0 } });
    expect(t.missingNotes()).toEqual([]);
  });

  it('an account whose object lost its save is refused as the server unavailable, never reset, and noted for the alert', async () => {
    const t = await setUp();
    await t.playDay(100);
    t.server.advance(DAY);
    await t.playDay(5000);
    const storage = t.loseSave();
    const refused = await t.call('GET', '/v1/save/softcore');
    expect(refused).toMatchObject({ status: 503, body: { error: 'unavailable' } });
    // Every call that would read the save, COPY TO OFFLINE's read and a save action among them: refused alike.
    expect((await t.call('GET', '/v1/save/softcore?copy=1')).status).toBe(503);
    expect((await t.call('POST', '/v1/save/softcore/actions', { base: 0, actions: [{ kind: 'putBack' }] })).status).toBe(503);
    expect((await t.call('POST', '/v1/save/softcore/smoke-gold', { gold: 1 }, SMOKE)).status).toBe(503);
    // No fresh save written in its place.
    const saves = storage.tables().includes('save') ? storage.db.prepare('SELECT data FROM save WHERE data IS NOT NULL').all() : [];
    expect(saves).toEqual([]);
    // Noted once a wake, by account id and mode, and the alert fires on it.
    expect(t.missingNotes()).toEqual([{ actor: 'server', action: 'save-missing', account: t.id, mode: 'softcore' }]);
    const alert = (await measure(t.server.env, t.server.now)).find((f) => f.name === 'save-missing');
    expect(alert).toMatchObject({ firing: true, value: 1, threshold: 1 });
    expect(alert?.line).toContain(`${t.id} (softcore)`);
    // Hardcore, never played, still plays.
    expect((await t.call('GET', '/v1/save/hardcore')).status).toBe(200);
  });

  it("a moderator's restore-save puts the lost save back, and the player plays on from it", async () => {
    const t = await setUp();
    await t.playDay(100);
    t.server.advance(DAY);
    await t.playDay(5000);
    const from = new Date(t.server.now).toISOString().slice(0, 10);
    t.loseSave();
    expect((await t.call('GET', '/v1/save/softcore')).status).toBe(503);
    // The dry run writes nothing: still refused after it.
    const dry = await t.admin('/account/restore-save', { account: t.id, mode: 'softcore', from });
    expect(dry).toMatchObject({ status: 200, body: { applied: false, gold: { now: 0, backup: 100 } } });
    expect((await t.call('GET', '/v1/save/softcore')).status).toBe(503);
    const done = await t.admin('/account/restore-save', { account: t.id, mode: 'softcore', from, apply: true });
    expect(done).toMatchObject({ status: 200, body: { applied: true, version: 1 } });
    const back = await t.call('GET', '/v1/save/softcore');
    expect(back).toMatchObject({ status: 200, body: { version: 1, save: { gold: 100 } } });
  });

  it('R2 failing while the object holds no save is no answer: refused 503, no fresh save, and the next call looks again', async () => {
    const t = await setUp();
    const list = t.runs.list.bind(t.runs);
    t.runs.list = async () => {
      throw new Error('R2 down');
    };
    // Its sign-in looked already (none found, once a wake): a restart looks again.
    t.restart();
    expect(await t.call('GET', '/v1/save/softcore')).toMatchObject({ status: 503, body: { error: 'unavailable' } });
    t.runs.list = list;
    expect(await t.call('GET', '/v1/save/softcore')).toMatchObject({ status: 200, body: { version: 0 } });
  });

  it('R2 failing never refuses a sign-in or a page open: `state` and the sessions look for nothing, and list nothing', async () => {
    const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
    let listed = 0;
    runs.list = async () => {
      listed++;
      throw new Error('R2 down');
    };
    const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN });
    // A new account's sign-in (its objects' sessions) and /v1/me, which asks each mode's object its `state`.
    const signed = await signIn(server, 'down@example.com', { session: 'bearer' });
    expect(signed.status).toBe(200);
    const auth = { authorization: `Bearer ${signed.body.session.token!}`, 'x-d2s-build': 'dev' };
    const me = await server.call('GET', '/v1/me', { headers: auth });
    expect(me.status).toBe(200);
    expect(listed).toBe(0);
    // Only a call that would make the save looks, and is refused while R2 can't say.
    expect((await server.call('GET', '/v1/save/hardcore', { headers: auth })).status).toBe(503);
    expect(listed).toBe(1);
  });

  it('a save held is never listed for: a normal call reads no R2', async () => {
    const t = await setUp();
    await t.call('GET', '/v1/save/softcore');
    let listed = 0;
    const list = t.runs.list.bind(t.runs);
    t.runs.list = (async (...args: Parameters<typeof list>) => {
      listed++;
      return list(...args);
    }) as typeof t.runs.list;
    t.server.advance(DAY);
    await t.playDay(100);
    await t.call('GET', '/v1/save/softcore');
    expect(listed).toBe(0);
  });
});
