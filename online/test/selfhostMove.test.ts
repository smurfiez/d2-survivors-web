// The self-host move (HOR-8536 spike, selfhostMove.ts): an account object's storage dumped whole by the admin call and
// put into a fresh object, which then dumps the same; off unless SELFHOST_MOVE is "on"; never over a save.
import { describe, expect, it } from 'vitest';
import { dumpObject, importObject, type ObjectDump } from '../src/selfhostMove.ts';
import { fakeBucket, fakeTables, FakeStorage, signIn, testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };

async function setUp(move = 'on') {
  const server = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN, SELFHOST_MOVE: move });
  const { body } = await signIn(server, 'mover@example.com', { session: 'bearer', name: 'Mover' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  await server.call('GET', '/v1/save/softcore', { headers: auth });
  await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...auth, ...SMOKE }, body: { gold: 4321 } });
  const admin = (method: string, path: string, sent?: unknown) => server.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(sent !== undefined && { body: sent }) });
  return { id: body.account.id as string, admin };
}

describe('the self-host move (HOR-8536 spike)', () => {
  it("dumps an object whole, and a fresh object it's put into dumps the same", async () => {
    const t = await setUp();
    const answer = await t.admin('GET', `/selfhost/dump?id=${t.id}&mode=softcore`);
    expect(answer.status).toBe(200);
    const dump = (await answer.json()) as ObjectDump;
    const save = dump.tables.find((table) => table.name === 'save')!;
    expect(String(save.rows[0].data)).toContain('4321');
    expect(dump.indexes.length).toBeGreaterThan(0);
    // Run_log's triggers with the indexes (HOR-9265, logItems.ts), put back after the rows.
    expect(dump.indexes.filter((sql) => /^CREATE TRIGGER/.test(sql)).map((sql) => /TRIGGER (?:IF NOT EXISTS )?(\w+)/.exec(sql)?.[1])).toEqual(['run_log_in', 'run_log_out']);
    const fresh = new FakeStorage();
    const done = importObject(fresh as unknown as DurableObjectStorage, dump);
    expect(done.rows).toBe(dump.tables.reduce((n, table) => n + table.rows.length, 0));
    expect(dumpObject(fresh.sql as unknown as SqlStorage, dump.alarm)).toEqual(dump);
    // Never over a save: a second import into the same object is refused, and the object is left as it was.
    expect(() => importObject(fresh as unknown as DurableObjectStorage, dump)).toThrow(/holds a save/);
    expect(dumpObject(fresh.sql as unknown as SqlStorage, dump.alarm)).toEqual(dump);
    // The rollback's replace: over an object holding other data, which goes whole.
    const other = new FakeStorage();
    other.sql.exec('CREATE TABLE stale (x INTEGER)');
    importObject(other as unknown as DurableObjectStorage, dump);
    other.sql.exec("UPDATE save SET data = 'changed'");
    importObject(other as unknown as DurableObjectStorage, dump, true);
    expect(dumpObject(other.sql as unknown as SqlStorage, dump.alarm)).toEqual(dump);
  });

  it("is refused through the Worker where it holds a save, and everywhere SELFHOST_MOVE isn't on", async () => {
    const t = await setUp();
    const dump = await (await t.admin('GET', `/selfhost/dump?id=${t.id}&mode=softcore`)).json();
    expect((await t.admin('POST', '/selfhost/import', { id: t.id, mode: 'softcore', dump })).status).toBe(500);
    const off = await setUp('');
    expect((await off.admin('GET', `/selfhost/dump?id=${off.id}&mode=softcore`)).status).toBe(403);
  });

  it("puts a simulation or a kit into the box's own bucket, and nothing else, only where SELFHOST is 1", async () => {
    const runs = fakeBucket({});
    const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN, SELFHOST: '1' });
    const put = (key: string, body = 'kit-bytes', headers: Record<string, string> = { authorization: `Bearer ${ADMIN}` }) =>
      server.call('PUT', `/v1/admin/selfhost/r2?binding=RUNS&key=${encodeURIComponent(key)}`, { headers: { ...headers, 'content-type': 'application/gzip' }, body });
    expect((await put('kits/20261124.1.json.gz')).status).toBe(200);
    expect(await (await runs.get('kits/20261124.1.json.gz'))!.text()).toBe('kit-bytes');
    // A shipped chunk's shape (HOR-9710), named for its file.
    expect((await put('chunks/Game-DFolb0HZ.js.json')).status).toBe(200);
    expect((await put('chunks/../runs/x.js.json')).status).toBe(400);
    expect((await put('runs/aSomeone/softcore/rX.json')).status).toBe(400);
    expect((await put('kits/20261124.1.json.gz', 'x', {})).status).toBe(404); // no admin key: the admin calls don't exist
    const cloudflare = testServer({ RUNS: fakeBucket({}), ADMIN_KEY: ADMIN });
    expect((await cloudflare.call('PUT', '/v1/admin/selfhost/r2?binding=RUNS&key=kits%2Fa.json', { headers: { authorization: `Bearer ${ADMIN}` }, body: 'x' })).status).toBe(404);
  });
});
