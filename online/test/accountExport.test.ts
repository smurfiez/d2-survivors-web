// The stage's export call (HOR-7871, accountExport.ts): an account's records as they are, read-only, for the release
// pipeline's stage to play an update on the testers' real history. Through the Worker's handler on fakes.ts.
import { describe, expect, it } from 'vitest';
import { objectRows, PAGE_BYTES, ROWS_MOST } from '../src/accountExport.ts';
import { fakeBucket, fakeTables, FakeStorage, signIn, testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };

async function setUp(overrides: Record<string, unknown> = {}) {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN, ...overrides });
  const { body } = await signIn(server, 'tester@example.com', { session: 'bearer', name: 'Tester' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const id = body.account.id;
  const call = async (method: string, path: string, sent?: unknown, headers: Record<string, string> = {}) => {
    const answer = await server.call(method, path, { headers: { ...auth, ...headers }, ...(sent !== undefined && { body: sent }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const exported = async (query: string, key = ADMIN) => {
    const answer = await server.call('GET', `/v1/admin/account/export?${query}`, { headers: { authorization: `Bearer ${key}` } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  // A save made and changed, so the softcore object holds its tables; a run log in R2 as an ended run leaves one.
  await call('GET', '/v1/save/softcore');
  await call('POST', '/v1/save/softcore/smoke-gold', { gold: 1234 }, SMOKE);
  await runs.put(`runs/${id}/softcore/rAAAAAAAAAAAAAAAA.json`, JSON.stringify({ turns: 'log' }));
  await runs.put('runs/aSomeoneElse0000/softcore/rBBBBBBBBBBBBBBBB.json', 'theirs');
  return { server, runs, id, call, exported };
}

describe("the stage's export call (HOR-7871)", () => {
  it("answers an account's manifest: its directory rows, each mode's tables, its run logs", async () => {
    const t = await setUp();
    const { status, body } = await t.exported(`id=${t.id}`);
    expect(status).toBe(200);
    expect(body.account).toBe(t.id);
    expect(body.exported.environment).toBe('staging');
    expect(body.d1.accounts).toHaveLength(1);
    expect(body.d1.accounts[0].name).toBe('Tester');
    // A way into the account, or a way to tie it to an email: never exported.
    for (const table of ['sessions', 'identities', 'codes', 'oauth_handoffs']) expect(body.d1[table]).toBeUndefined();
    for (const [column, value] of Object.entries(body.d1.accounts[0])) if (/address|folded/i.test(column)) expect(value).toBeNull();
    const soft = body.objects.softcore.tables as { name: string; sql: string; rows: number }[];
    expect(soft.find((tb) => tb.name === 'save')).toMatchObject({ rows: 1 });
    expect(soft.find((tb) => tb.name === 'save')!.sql).toMatch(/CREATE TABLE/);
    // Read-only: a second export finds the objects as the first did.
    expect((await t.exported(`id=${t.id}`)).body.objects).toEqual(body.objects);
    expect(body.r2.map((o: { key: string }) => o.key)).toEqual([`runs/${t.id}/softcore/rAAAAAAAAAAAAAAAA.json`]);
  });

  it("pages an object table's rows, and hands one of its run logs, never another account's", async () => {
    const t = await setUp();
    const rows = await t.exported(`id=${t.id}&mode=softcore&table=save`);
    expect(rows.status).toBe(200);
    expect(rows.body.rows).toHaveLength(1);
    expect(rows.body.next).toBeNull();
    expect(rows.body.rows[0]._rowid).toBe(1);
    expect((await t.exported(`id=${t.id}&mode=softcore&table=save&after=1`)).body.rows).toEqual([]);
    expect((await t.exported(`id=${t.id}&mode=softcore&table=nothing`)).status).toBe(404);
    expect((await t.exported(`id=${t.id}&mode=softcore&table=save;drop`)).status).toBe(400);
    const log = await t.exported(`id=${t.id}&object=${encodeURIComponent(`runs/${t.id}/softcore/rAAAAAAAAAAAAAAAA.json`)}`);
    expect(log.status).toBe(200);
    expect(Buffer.from(log.body.base64, 'base64').toString('utf8')).toBe('{"turns":"log"}');
    expect((await t.exported(`id=${t.id}&object=${encodeURIComponent('runs/aSomeoneElse0000/softcore/rBBBBBBBBBBBBBBBB.json')}`)).status).toBe(400);
    expect((await t.exported(`id=${t.id}&object=${encodeURIComponent(`runs/${t.id}/../aSomeoneElse0000/x`)}`)).status).toBe(400);
  });

  it('lists the accounts that played, or every one with all=1', async () => {
    const t = await setUp();
    expect((await t.exported('list=1')).body.accounts).toEqual([]);
    const all = (await t.exported('list=1&all=1')).body;
    expect(all.accounts.map((a: { id: string }) => a.id)).toEqual([t.id]);
    expect(all.next).toBeNull();
  });

  it('is the moderator\'s alone, and refused on live unless ACCOUNT_EXPORT is "on"', async () => {
    const t = await setUp();
    expect((await t.exported(`id=${t.id}`, 'wrong-key-wrong-key-wrong-key-wrong-key')).status).toBe(404);
    const live = await setUp({ ENVIRONMENT: 'live' });
    const refused = await live.exported(`id=${live.id}`);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe('export_off');
    const allowed = await setUp({ ENVIRONMENT: 'live', ACCOUNT_EXPORT: 'on' });
    expect((await allowed.exported(`id=${allowed.id}`)).status).toBe(200);
  });

  it('keeps a page of rows to its count and bytes, the rest after it', () => {
    const storage = new FakeStorage();
    storage.sql.exec('CREATE TABLE big (n INTEGER, data TEXT, raw BLOB)');
    for (let i = 0; i < ROWS_MOST + 5; i++) storage.sql.exec('INSERT INTO big VALUES (?, ?, ?)', i, 'x', new Uint8Array([1, 2, 3]));
    const first = objectRows(storage.sql as unknown as SqlStorage, 'big', 0);
    expect(first.rows).toHaveLength(ROWS_MOST);
    expect(first.rows[0].raw).toEqual({ $b64: 'AQID' });
    const second = objectRows(storage.sql as unknown as SqlStorage, 'big', first.next!);
    expect(second.rows).toHaveLength(5);
    expect(second.next).toBeNull();
    const wide = new FakeStorage();
    wide.sql.exec('CREATE TABLE wide (data TEXT)');
    for (let i = 0; i < 40; i++) wide.sql.exec('INSERT INTO wide VALUES (?)', 'y'.repeat(100_000));
    const paged = objectRows(wide.sql as unknown as SqlStorage, 'wide', 0);
    expect(paged.rows.length).toBeLessThan(40);
    expect(paged.rows.length * 100_000).toBeLessThanOrEqual(PAGE_BYTES + 200_000);
    expect(paged.next).toBe(paged.rows.length);
  });
});
