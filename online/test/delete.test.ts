// Delete my account (HOR-7087): the account, both modes' objects and every session go. Run in Node on fakes.ts.
import { describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';

const rows = (server: ReturnType<typeof testServer>, table: string) => (server.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('one object per account and mode', () => {
  it("makes the account's Softcore and Hardcore objects at its first sign-in, each with an empty save", async () => {
    const server = testServer();
    const { body } = await signIn(server);
    const names = [...server.accounts.objects.keys()].sort();
    expect(names).toEqual([`${body.account.id}:hardcore`, `${body.account.id}:softcore`]);
    for (const { storage } of server.accounts.objects.values()) {
      expect(storage.tables().sort()).toEqual(['account', 'grants', 'last_act', 'save', 'seeds']);
      expect(storage.db.prepare('SELECT version, data FROM save').all()).toEqual([{ version: 0, data: null }]);
    }
  });

  it('answers its calls one at a time, in order', async () => {
    const server = testServer();
    const { body } = await signIn(server);
    const stub = server.env.ACCOUNTS.get(server.env.ACCOUNTS.idFromName(`${body.account.id}:softcore`));
    const call = (op: string) =>
      stub.fetch('https://account.internal/', { method: 'POST', body: JSON.stringify({ op, mode: 'softcore', account: { id: body.account.id, created: 1 } }) });
    const answers = await Promise.all([call('state'), call('delete'), call('state')]);
    const [first] = (await Promise.all(answers.slice(0, 1).map((answer) => answer.json()))) as { account: { created: number } }[];
    expect(first.account.created).not.toBe(1);
    // The delete went between them: the last is a deleted account's, answered as signed out, nothing made again (HOR-7592).
    expect(answers[2].status).toBe(401);
  });
});

describe('delete my account', () => {
  it('removes the account, its objects, every session and any code waiting', async () => {
    const server = testServer();
    const web = await signIn(server, 'gone@example.com');
    const desk = await signIn(server, 'gone@example.com', { session: 'bearer' });
    await signIn(server, 'stays@example.com');
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'gone@example.com', turnstile: 'pass' } });
    expect([rows(server, 'accounts'), rows(server, 'sessions'), rows(server, 'codes')]).toEqual([2, 3, 1]);
    // Its records' bases in D1 (HOR-9281, migration 0044), and another account's, kept.
    const base = server.db.prepare("INSERT INTO record_bases (account, key, grp, json, at) VALUES (?, 'r1', 'softcore:amazon', '{}', 1)");
    base.run(web.body.account.id);
    base.run('another');

    const deleted = await server.call('DELETE', '/v1/me', { headers: { cookie: web.cookie, origin: 'https://d2survivors.example' } });
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ deleted: true });
    expect(deleted.headers.get('set-cookie')).toContain('Max-Age=0');

    expect([rows(server, 'accounts'), rows(server, 'sessions'), rows(server, 'codes')]).toEqual([1, 1, 0]);
    expect(server.db.prepare('SELECT account FROM record_bases').all()).toEqual([{ account: 'another' }]);
    for (const [name, { storage }] of server.accounts.objects) {
      // A deleted account's objects keep their mark alone (HOR-7592), whatever SESSIONS_IN_OBJECTS says.
      expect(storage.tables().sort()).toEqual(name.startsWith(web.body.account.id) ? ['auth_deleted'] : ['account', 'grants', 'last_act', 'save', 'seeds']);
    }
    expect((await server.call('GET', '/v1/me', { headers: { cookie: web.cookie } })).status).toBe(401);
    expect((await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${desk.body.session.token}` } })).status).toBe(401);

    // Signing in again makes a new account.
    const again = await signIn(server, 'gone@example.com');
    expect(again.body.created).toBe(true);
    expect(again.body.account.id).not.toBe(web.body.account.id);
  });

  it('takes a bearer token from the desktop app', async () => {
    const server = testServer();
    const desk = await signIn(server, 'desk@example.com', { session: 'bearer' });
    const deleted = await server.call('DELETE', '/v1/me', { headers: { authorization: `Bearer ${desk.body.session.token}` } });
    expect(deleted.status).toBe(200);
    expect(rows(server, 'accounts')).toBe(0);
  });

  it('can be tried again when an object fails part way: the directory goes last', async () => {
    const server = testServer();
    const desk = await signIn(server, 'retry@example.com', { session: 'bearer' });
    const headers = { authorization: `Bearer ${desk.body.session.token}` };
    const real = server.env.ACCOUNTS.get.bind(server.env.ACCOUNTS);
    let failing = true;
    server.env.ACCOUNTS.get = ((id: DurableObjectId) => {
      const stub = real(id);
      return { fetch: (...args: Parameters<typeof stub.fetch>) => (failing && String(id).endsWith(':hardcore') ? Promise.resolve(new Response('', { status: 500 })) : stub.fetch(...args)) };
    }) as typeof server.env.ACCOUNTS.get;
    const cut = await server.call('DELETE', '/v1/me', { headers });
    expect(cut.status).toBe(500);
    expect(rows(server, 'accounts')).toBe(1);
    failing = false;
    expect((await server.call('DELETE', '/v1/me', { headers })).status).toBe(200);
    expect(rows(server, 'accounts')).toBe(0);
  });

  it('a delete cut short after the objects is finished by the next sign-in, which makes a new account (HOR-8635)', async () => {
    const server = testServer();
    const desk = await signIn(server, 'locked-out@example.com', { session: 'bearer' });
    const old = desk.body.account.id;
    // The objects deleted, then D1's batch fails: the directory keeps the account, its objects only their mark.
    const batch = server.env.DB.batch.bind(server.env.DB);
    server.env.DB.batch = (() => Promise.reject(new Error('D1 gone'))) as typeof server.env.DB.batch;
    const cut = await server.call('DELETE', '/v1/me', { headers: { authorization: `Bearer ${desk.body.session.token}` } });
    expect(cut.status).toBe(500);
    server.env.DB.batch = batch;
    expect(rows(server, 'accounts')).toBe(1);
    expect(server.accounts.objects.get(`${old}:softcore`)?.storage.tables()).toEqual(['auth_deleted']);

    // The game dropped its token: the player signs in again with the same address, and gets in on a new account.
    const again = await signIn(server, 'locked-out@example.com', { session: 'bearer' });
    expect(again.status).toBe(200);
    expect(again.body.created).toBe(true);
    expect(again.body.account.id).not.toBe(old);
    expect(rows(server, 'accounts')).toBe(1);
    expect((await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${again.body.session.token}` } })).status).toBe(200);
  });

  it("a session whose account's objects refuse it (deleted, its mark) is answered 401, never a server error", async () => {
    const server = testServer();
    const desk = await signIn(server, 'cut@example.com', { session: 'bearer' });
    const headers = { authorization: `Bearer ${desk.body.session.token}` };
    // The delete cut short after the objects (HOR-8635): D1 keeps the account and its session, the objects their mark.
    const batch = server.env.DB.batch.bind(server.env.DB);
    server.env.DB.batch = (() => Promise.reject(new Error('D1 gone'))) as typeof server.env.DB.batch;
    await server.call('DELETE', '/v1/me', { headers });
    server.env.DB.batch = batch;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const me = await server.call('GET', '/v1/me', { headers });
      expect(me.status).toBe(401);
      expect(((await me.json()) as { error: string }).error).toBe('unauthorized');
      // Not the catch-all's "unhandled" line, which the box's error rate counted (~2 a minute on 25 Nov).
      expect(errors.mock.calls.filter((c) => c[0] === 'unhandled')).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("a live account's sign-in is untouched by the check (HOR-8635)", async () => {
    const server = testServer();
    const first = await signIn(server, 'stays@example.com');
    const again = await signIn(server, 'stays@example.com');
    expect(again.body.created).toBe(false);
    expect(again.body.account.id).toBe(first.body.account.id);
  });
});
