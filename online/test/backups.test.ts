// The saves' daily backups and a moderator's restore (HOR-7725): each account object puts its save in R2 at the first
// call of a day that plays, where it changed since the last backup, and keeps the last BACKUP_DAYS; `restore-save` says
// what a backup would change, and puts it back only when told to, never while a run is open. Through the Worker's
// handler on fakes.ts.
import { describe, expect, it } from 'vitest';
import { BACKUP_DAYS, backupKey } from '../src/account.ts';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const DAY = 24 * 3600_000;
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };

async function setUp() {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN });
  const { body } = await signIn(server, 'saves@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const id = body.account.id;
  const call = async (method: string, path: string, sent?: unknown, headers: Record<string, string> = {}) => {
    const answer = await server.call(method, path, { headers: { ...auth, ...headers }, ...(sent !== undefined && { body: sent }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const admin = async (method: 'GET' | 'POST', path: string, sent?: Record<string, unknown>) => {
    const answer = await server.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(sent && { body: { actor: 'test', reason: 'the test', ...sent } }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  /** A day's play: the save loaded, its gold set (a change), and loaded again. */
  const playDay = async (gold: number) => {
    await call('GET', '/v1/save/softcore');
    await call('POST', '/v1/save/softcore/smoke-gold', { gold }, SMOKE);
    return call('GET', '/v1/save/softcore');
  };
  const keys = () => [...runs.objects.keys()].filter((k) => k.includes('/backups/')).sort();
  return { server, runs, id, call, admin, playDay, keys };
}

describe("the saves' daily backups (HOR-7725)", () => {
  it('back up the save as it stood at the first call of each day it changed, and keep the last BACKUP_DAYS', async () => {
    const t = await setUp();
    await t.playDay(100);
    // The first day's save was made by its first load: nothing to back up before it.
    expect(t.keys()).toEqual([]);
    t.server.advance(DAY);
    await t.playDay(200);
    const day = (n: number) => new Date(t.server.now - n * DAY).toISOString().slice(0, 10);
    expect(t.keys()).toEqual([backupKey(t.id, 'softcore', day(0))]);
    const first = JSON.parse(new TextDecoder().decode(t.runs.objects.get(backupKey(t.id, 'softcore', day(0)))!));
    expect(first.save.gold).toBe(100);
    // The next day's first call backs up what the day before changed (gold 200); a day with no change since takes none.
    t.server.advance(DAY);
    await t.call('GET', '/v1/save/softcore');
    expect(t.keys()).toHaveLength(2);
    t.server.advance(DAY);
    await t.call('GET', '/v1/save/softcore');
    expect(t.keys()).toHaveLength(2);
    // Ten days of play: the last BACKUP_DAYS kept, the older deleted.
    for (let i = 0; i < 10; i++) {
      t.server.advance(DAY);
      await t.playDay(300 + i);
    }
    expect(t.keys()).toHaveLength(BACKUP_DAYS);
    expect(t.keys().at(-1)).toBe(backupKey(t.id, 'softcore', day(0)));
    const listed = await t.admin('GET', `/backups?id=${t.id}`);
    expect(listed.body.backups.softcore).toHaveLength(BACKUP_DAYS);
    expect(listed.body.backups.hardcore).toEqual([]);
  });

  it("are put back by a moderator: a dry run says what would change, --apply does it, every page's copy loads it again", async () => {
    const t = await setUp();
    await t.playDay(100);
    t.server.advance(DAY);
    const before = await t.playDay(5000);
    const from = new Date(t.server.now).toISOString().slice(0, 10);
    // Dry: nothing changes.
    const dry = await t.admin('POST', '/account/restore-save', { account: t.id, mode: 'softcore', from });
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ applied: false, gold: { now: 5000, backup: 100 }, changed: ['gold'] });
    expect((await t.call('GET', '/v1/save/softcore')).body.save.gold).toBe(5000);
    // Applied: the backup's save, its version one on, logged; a page on the old version is told its copy is stale.
    const done = await t.admin('POST', '/account/restore-save', { account: t.id, mode: 'softcore', from, apply: true });
    expect(done.body).toMatchObject({ applied: true, version: before.body.version + 1 });
    const after = await t.call('GET', '/v1/save/softcore');
    expect(after.body.save.gold).toBe(100);
    const stale = await t.call('POST', '/v1/save/softcore/actions', { base: before.body.version, actions: [{ kind: 'putBack' }] });
    expect(stale.body.refused).toEqual({ at: 0, error: 'stale' });
    expect(t.server.db.prepare("SELECT action, reason FROM moderation WHERE action = 'restore-save'").all()).toEqual([{ action: 'restore-save', reason: `from ${from}: the test` }]);
    // A day with no backup is said so, with the days there are.
    const none = await t.admin('POST', '/account/restore-save', { account: t.id, mode: 'softcore', from: '2020-01-01' });
    expect(none).toMatchObject({ status: 404, body: { error: 'no_backup', backups: [from] } });
  });

  it('are never put back while a run is open, and go with the account when it is deleted', async () => {
    const t = await setUp();
    await t.playDay(100);
    t.server.advance(DAY);
    const loaded = await t.playDay(200);
    const from = new Date(t.server.now).toISOString().slice(0, 10);
    const started = await t.call('POST', '/v1/run/softcore/start', { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: loaded.body.version, hash: loaded.body.hash });
    expect(started.status).toBe(200);
    const refused = await t.admin('POST', '/account/restore-save', { account: t.id, mode: 'softcore', from, apply: true });
    expect(refused).toMatchObject({ status: 409, body: { error: 'run_open' } });
    expect(t.keys()).toHaveLength(1);
    // The run over, the account deleted: its backups with it.
    await t.call('POST', '/v1/run/softcore/end', { run: started.body.run });
    expect((await t.call('DELETE', '/v1/me')).status).toBe(200);
    expect(t.keys()).toEqual([]);
  });
});
