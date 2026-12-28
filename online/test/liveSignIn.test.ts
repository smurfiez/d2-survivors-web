// The beta's one sign-in (HOR-8709, liveSignIn.ts): `POST /v1/auth/live` takes a live session token, asks live's own
// `GET /v1/me` whether it accepts it, and signs in to the beta account keyed on the live account's id, with live's name.
// It exists on the beta server alone (staging or dev, BETA_COPY on): anywhere else, no such call, before the body is
// read. A token live refuses signs in to nothing; live's token is never kept.
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';

const LIVE = 'https://api.d2survivors.example';
const TOKEN = 's2.aLiveAccount0123456789.1790000000000.liveRandomPart0123456789.0123456789abcdef0123456789abcdef';

/** Live's server as the beta server meets it: its accounts by token, and every call it's asked. */
function liveServer(server: ReturnType<typeof testServer>, accounts: Record<string, { id: string; name: string | null }>, options: { status?: number; minBuild?: string; hang?: boolean } = {}) {
  const asked: { url: string; authorization: string | null; build: string | null }[] = [];
  server.network.push(async (url, init) => {
    if (!url.startsWith(LIVE) && !url.startsWith('http://live.test')) return null;
    const headers = new Headers(init.headers);
    asked.push({ url, authorization: headers.get('authorization'), build: headers.get('x-d2s-build') });
    if (options.hang) {
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    }
    if (options.status) return Response.json({ error: 'internal' }, { status: options.status });
    if (options.minBuild && headers.get('x-d2s-build') !== options.minBuild) return Response.json({ error: 'build_old', minBuild: options.minBuild }, { status: 426 });
    const token = /^Bearer (.+)$/.exec(headers.get('authorization') ?? '')?.[1] ?? '';
    const account = accounts[token];
    if (!account) return Response.json({ error: 'unauthorized' }, { status: 401 });
    return Response.json({ account: { ...account, created: 1, state: 'active', claimed: false }, modes: {}, methods: ['email'] });
  });
  return asked;
}

const enter = (server: ReturnType<typeof testServer>, body: Record<string, unknown>) => server.call('POST', '/v1/auth/live', { headers: { 'x-d2s-build': 'dev' }, body });
type Entered = { account: { id: string; name: string | null }; created: boolean; fresh: boolean; session: { token?: string } };

describe("the beta's one sign-in with live (HOR-8709)", () => {
  it('is no call at all on live, on the candidate, or with BETA_COPY off, whatever the body or method', async () => {
    for (const env of [{ ENVIRONMENT: 'live', BETA_COPY: 'on' }, { ENVIRONMENT: 'candidate', BETA_COPY: 'on' }, {}, { BETA_COPY: 'off' }]) {
      const server = testServer(env);
      const asked = liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' } });
      const answer = await enter(server, { token: TOKEN, session: 'bearer' });
      expect(answer.status, JSON.stringify(env)).toBe(404);
      expect(((await answer.json()) as { error: string }).error).toBe('not_found');
      expect((await server.call('GET', '/v1/auth/live', { headers: { 'x-d2s-build': 'dev' } })).status).toBe(404);
      expect((await server.call('POST', '/v1/auth/live', { headers: { 'x-d2s-build': 'dev', 'content-type': 'text/plain' }, body: 'x' })).status).toBe(404);
      expect(asked).toEqual([]);
    }
  });

  it("refuses a token live doesn't accept, and one that isn't a token without asking live", async () => {
    const server = testServer({ BETA_COPY: 'on' });
    const asked = liveServer(server, {});
    for (const token of [undefined, '', 'not a token', 42, 's3.whatever0123456789abcdef']) {
      const answer = await enter(server, { token, session: 'bearer' });
      expect(answer.status, String(token)).toBe(401);
      expect(((await answer.json()) as { error: string }).error).toBe('live_refused');
    }
    expect(asked).toEqual([]);
    const refused = await enter(server, { token: TOKEN, session: 'bearer' });
    expect(refused.status).toBe(401);
    expect(((await refused.json()) as { error: string; session?: unknown }).error).toBe('live_refused');
    expect(asked).toHaveLength(1);
    expect(refused.headers.get('set-cookie')).toBeNull();
    // Nothing made.
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toEqual({ n: 0 });
  });

  it("says live is out of reach where it doesn't answer, or answers otherwise", async () => {
    for (const options of [{ status: 500 }, { status: 503 }, { hang: true }]) {
      const server = testServer({ BETA_COPY: 'on' });
      liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' } }, options);
      const answer = await enter(server, { token: TOKEN, session: 'bearer' });
      expect(answer.status, JSON.stringify(options)).toBe(502);
      expect(((await answer.json()) as { error: string }).error).toBe('live_unreachable');
    }
  }, 20_000);

  it("asks live's own /v1/me with the token and a release build, again with the build live names where it's older", async () => {
    const server = testServer({ BETA_COPY: 'on' });
    const asked = liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' } }, { minBuild: '20261201.3' });
    const answer = await enter(server, { token: TOKEN, build: '20261125.1', session: 'bearer' });
    expect(answer.status).toBe(200);
    expect(asked.map((a) => [a.url, a.authorization, a.build])).toEqual([
      [`${LIVE}/v1/me`, `Bearer ${TOKEN}`, '20261125.1'],
      [`${LIVE}/v1/me`, `Bearer ${TOKEN}`, '20261201.3'],
    ]);
    // LIVE_API names another live (a local stand-in).
    const local = testServer({ BETA_COPY: 'on', LIVE_API: 'http://live.test/' });
    const there = liveServer(local, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' } });
    expect((await enter(local, { token: TOKEN, build: 'dev', session: 'bearer' })).status).toBe(200);
    expect(there.map((a) => [a.url, a.build])).toEqual([['http://live.test/v1/me', '20261125.1']]);
  });

  it('signs in to the beta account keyed on the live id, with its name: made once, found after, fresh until a save is written', async () => {
    const server = testServer({ BETA_COPY: 'on' });
    liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' }, [`${TOKEN}b`]: { id: 'aLiveAccount0123456789', name: 'Deckard' }, [`${TOKEN}c`]: { id: 'aOtherLiveAccount01234', name: 'Akara' } });
    const first = await enter(server, { token: TOKEN, session: 'bearer' });
    expect(first.status).toBe(200);
    const made = (await first.json()) as Entered;
    expect(made.created).toBe(true);
    expect(made.fresh).toBe(true);
    expect(made.account.name).toBe('Deckard');
    // Never live's id: a beta account of its own.
    expect(made.account.id).not.toBe('aLiveAccount0123456789');
    expect(made.session.token).toMatch(/^s[12]\./);
    expect(made.session.token).not.toBe(TOKEN);
    const auth = { authorization: `Bearer ${made.session.token}`, 'x-d2s-build': 'dev' };
    const me = (await (await server.call('GET', '/v1/me', { headers: auth })).json()) as { account: { id: string; name: string }; methods: string[] };
    expect(me.account).toMatchObject({ id: made.account.id, name: 'Deckard' });
    // Signed in with live: no email way in listed.
    expect(me.methods).toEqual([]);
    // Again (another live session of the same live account): the same beta account, still fresh.
    const again = (await (await enter(server, { token: `${TOKEN}b`, session: 'bearer' })).json()) as Entered;
    expect(again).toMatchObject({ created: false, fresh: true, account: { id: made.account.id } });
    // Its save read once (the camp opened): no longer fresh.
    await server.call('GET', '/v1/save/softcore', { headers: auth });
    const later = (await (await enter(server, { token: TOKEN, session: 'bearer' })).json()) as Entered;
    expect(later).toMatchObject({ created: false, fresh: false, account: { id: made.account.id } });
    // Another live account, another beta account.
    const other = (await (await enter(server, { token: `${TOKEN}c`, session: 'bearer' })).json()) as Entered;
    expect(other.account.id).not.toBe(made.account.id);
    expect(other.account.name).toBe('Akara');
    // A cookie session where none is asked for, as every sign-in.
    const cookie = await enter(server, { token: TOKEN });
    expect(cookie.headers.get('set-cookie')).toMatch(/^__Host-d2s-session=/);
    expect(((await cookie.json()) as Entered).session.token).toBeUndefined();
  });

  it("never keeps live's token", async () => {
    const server = testServer({ BETA_COPY: 'on' });
    liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' } });
    expect((await enter(server, { token: TOKEN, session: 'bearer' })).status).toBe(200);
    const tables = (server.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    for (const table of tables) {
      const rows = JSON.stringify(server.db.prepare(`SELECT * FROM "${table}"`).all());
      expect(rows.includes(TOKEN), table).toBe(false);
      expect(rows.includes('liveRandomPart'), table).toBe(false);
    }
  });

  it("takes live's name from a beta account made before the one sign-in, never from another live player's", async () => {
    const server = testServer({ BETA_COPY: 'on' });
    // Tonight's old way: a beta account of its own, named Deckard.
    const old = await signIn(server, 'old@example.com', { name: 'Deckard', session: 'bearer' });
    expect(old.body.account.name).toBe('Deckard');
    liveServer(server, { [TOKEN]: { id: 'aLiveAccount0123456789', name: 'Deckard' }, [`${TOKEN}c`]: { id: 'aOtherLiveAccount01234', name: 'deckard' } });
    const made = (await (await enter(server, { token: TOKEN, session: 'bearer' })).json()) as Entered;
    expect(made.account.name).toBe('Deckard');
    const before = (await (await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${old.body.session.token}`, 'x-d2s-build': 'dev' } })).json()) as { account: { name: string; nameReset: boolean } };
    expect(before.account.name).toMatch(/^Wanderer_/);
    expect(before.account.nameReset).toBe(true);
    // Another live account whose name is the same, any case: the beta keeps it with its first live owner, and asks.
    const other = (await (await enter(server, { token: `${TOKEN}c`, session: 'bearer' })).json()) as Entered;
    expect(other.account.name).toBeNull();
  });
});
