// A player's standing and appeal (HOR-9453, src/standing.ts): a hidden or junk-loot account sees it and why in plain
// words, and sends one appeal a week, kept in D1 with the server's facts and filed in Linear where the server has a key.
// Run in Node on fakes.ts.
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';
import { APPEAL_EVERY_MS, APPEAL_LINEAR, APPEAL_MOST, appealIssue, appealText, standingFrom, whyOf, type Standing } from '../src/standing.ts';
import type { Env } from '../src/env.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

function setUp(overrides: Partial<Env> = {}) {
  return testServer({ ADMIN_KEY, ...overrides });
}
type Server = ReturnType<typeof setUp>;

async function player(server: Server, address = 'player@example.com') {
  const signed = await signIn(server, address, { session: 'bearer' });
  expect(signed.status).toBe(200);
  return { id: signed.body.account.id, token: signed.body.session.token! };
}

const standing = async (server: Server, token: string) => {
  const answer = await server.call('GET', '/v1/me/standing', { headers: bearer(token) });
  expect(answer.status).toBe(200);
  return ((await answer.json()) as { standing: Standing }).standing;
};
const appeal = (server: Server, token: string, text: unknown) => server.call('POST', '/v1/me/appeal', { headers: bearer(token), body: { text, build: '20261215.1' } });
const moderate = async (server: Server, path: string, account: string, reason: string) => {
  const answer = await server.call('POST', `/v1/admin${path}`, { headers: admin, body: { account, reason } });
  expect(answer.status).toBe(200);
};

describe('the standing', () => {
  it('is good for an account nothing marked, which has nothing to appeal', async () => {
    const server = setUp();
    const { token } = await player(server);
    expect(await standing(server, token)).toEqual({ hidden: false, hiddenSince: null, hiddenWhy: null, junk: false, junkSince: null, junkWhy: null, appealed: null, nextAppeal: null });
    const refused = await appeal(server, token, 'please');
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: string }).error).toBe('no_standing');
  });

  it('says hidden, since when and why, and junk loot apart; lifted, it says neither', async () => {
    const server = setUp();
    const { id } = await player(server);
    const hiddenAt = server.now;
    await moderate(server, '/account/hide', id, 'HOR-8849: outside code takes save actions with no press');
    server.advance(60_000);
    await moderate(server, '/account/junk-loot', id, 'proven cheater');
    // A moderator's hide signs the player out (auth_v): signed in again.
    const { token } = await player(server);
    const marked = await standing(server, token);
    expect(marked).toMatchObject({ hidden: true, hiddenSince: hiddenAt, hiddenWhy: 'script', junk: true, junkSince: hiddenAt + 60_000, junkWhy: 'moderator' });
    await moderate(server, '/account/unhide', id, 'shown again');
    await moderate(server, '/account/junk-loot-off', id, 'lifted');
    const again = await player(server);
    expect(await standing(server, again.token)).toMatchObject({ hidden: false, hiddenWhy: null, junk: false, junkWhy: null });
  });

  it('tells the three kinds apart, never the reason itself', () => {
    expect(whyOf({ actor: 'replays', reason: 'for the ban wave of 2026-12-15: act 2 checksum differs' })).toBe('replay');
    expect(whyOf({ actor: 'owner', reason: 'HOR-8849, owner 15 Dec: outside code takes save actions with no press (craftStep from <anonymous>:7:23)' })).toBe('script');
    expect(whyOf({ actor: 'owner', reason: 'abusive name' })).toBe('moderator');
    // Words that only hold one: never told as outside code.
    expect(whyOf({ actor: 'owner', reason: 'see the description and the transcript; a robot-like name; automatic flags' })).toBe('moderator');
    expect(whyOf({ actor: 'owner', reason: 'runs a bot' })).toBe('script');
    expect(whyOf(undefined)).toBeNull();
    // Hidden before the log: a moderator's, since unknown.
    expect(standingFrom({ state: 'hidden' }, [], null, 0)).toMatchObject({ hidden: true, hiddenSince: null, hiddenWhy: 'moderator' });
  });
});

describe('the appeal', () => {
  it('is kept with the facts, filed in Linear, logged, and one a week', async () => {
    const asked: { url: string; body: { variables: { input: Record<string, unknown> } }; key: string | null }[] = [];
    {
      const server = setUp({ LINEAR_API_KEY: 'lin_api_test' });
      server.network.push(async (url, init) => {
        if (url !== APPEAL_LINEAR.url) return null;
        asked.push({ url, body: JSON.parse(String(init.body)), key: new Headers(init.headers).get('authorization') });
        return Response.json({ data: { issueCreate: { success: true, issue: { identifier: 'HOR-99999' } } } });
      });
      const { id } = await player(server);
      server.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'replays', 'refused', ?, 'softcore', 'rAAAAAAAAAAAAAAAA', 'act 1 checksum differs')").run(server.now - 1000, id);
      await moderate(server, '/account/hide', id, 'a moderator looked');
      const { token } = await player(server);
      const sent = await appeal(server, token, '  I never cheated.\r\nI play on a slow laptop.\u0007 ');
      expect(sent.status).toBe(200);
      const after = ((await sent.json()) as { standing: Standing }).standing;
      expect(after).toMatchObject({ hidden: true, appealed: server.now, nextAppeal: server.now + APPEAL_EVERY_MS });

      const row = server.db.prepare('SELECT * FROM appeals').get() as Record<string, unknown>;
      expect(row).toMatchObject({ account: id, hidden: 1, junk: 0, text: 'I never cheated.\nI play on a slow laptop.', issue: 'HOR-99999', filed: server.now });
      expect(String(row.facts)).toContain('replays/refused softcore rAAAAAAAAAAAAAAAA: act 1 checksum differs');
      expect(String(row.facts)).toContain('build 20261215.1');
      expect(asked).toHaveLength(1);
      expect(asked[0].url).toBe(APPEAL_LINEAR.url);
      expect(asked[0].key).toBe('lin_api_test');
      expect(asked[0].body.variables.input).toMatchObject({ labelIds: [APPEAL_LINEAR.labelId], projectId: APPEAL_LINEAR.projectId });
      expect(String(asked[0].body.variables.input.title)).toMatch(/^\[Appeal\] .*: hidden$/);
      expect(server.db.prepare("SELECT reason FROM moderation WHERE action = 'appeal'").get()).toEqual({ reason: `appeal #${row.id}` });

      const again = await appeal(server, token, 'still me');
      expect(again.status).toBe(429);
      server.advance(APPEAL_EVERY_MS);
      expect((await appeal(server, token, 'a week on')).status).toBe(200);
    }
  });

  it('waits in D1 with no Linear key or when Linear fails, for online-mod appeals and appeal-filed', async () => {
    {
      for (const key of [undefined, 'lin_api_test']) {
        const server = setUp(key ? { LINEAR_API_KEY: key } : {});
        server.network.push(async (url) => (url === APPEAL_LINEAR.url ? new Response('down', { status: 502 }) : null));
        const { id } = await player(server);
        await moderate(server, '/account/junk-loot', id, 'proven cheater');
        const { token } = await player(server);
        expect((await appeal(server, token, 'why?')).status).toBe(200);
        const listed = (await (await server.call('GET', '/v1/admin/appeals?unfiled', { headers: admin })).json()) as { appeals: { id: number; account: string; issue: string | null }[] };
        expect(listed.appeals).toHaveLength(1);
        expect(listed.appeals[0]).toMatchObject({ account: id, issue: null });
        const filed = await server.call('POST', '/v1/admin/appeal/filed', { headers: admin, body: { id: listed.appeals[0].id, issue: 'HOR-123', reason: 'filed by hand' } });
        expect(filed.status).toBe(200);
        const left = (await (await server.call('GET', '/v1/admin/appeals?unfiled', { headers: admin })).json()) as { appeals: unknown[] };
        expect(left.appeals).toHaveLength(0);
      }
    }
  });

  it('keeps one of two sent at once, the other refused as the week\'s second', async () => {
    const server = setUp();
    const { id } = await player(server);
    await moderate(server, '/account/hide', id, 'a moderator looked');
    const { token } = await player(server);
    const both = await Promise.all([appeal(server, token, 'once'), appeal(server, token, 'twice')]);
    expect(both.map((a) => a.status).sort()).toEqual([200, 429]);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM appeals').get()).toEqual({ n: 1 });
    expect(server.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'appeal'").get()).toEqual({ n: 1 });
  });

  it('refuses no text, and goes with its account', async () => {
    const server = setUp();
    const { id } = await player(server);
    await moderate(server, '/account/hide', id, 'a moderator looked');
    const { token } = await player(server);
    expect((await appeal(server, token, '   ')).status).toBe(400);
    expect((await appeal(server, token, 42)).status).toBe(400);
    expect((await appeal(server, token, 'me')).status).toBe(200);
    expect((await server.call('DELETE', '/v1/me', { headers: bearer(token) })).status).toBe(200);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM appeals').get()).toEqual({ n: 0 });
  });

  it("keeps the player's text inside its block and at most APPEAL_MOST", () => {
    expect(appealText('x'.repeat(APPEAL_MOST + 50))).toHaveLength(APPEAL_MOST);
    const { body } = appealIssue({
      account: { id: 'aAAAAAAAAAAAA', name: 'Hero', created: 0, state: 'hidden' },
      standing: standingFrom({ state: 'hidden' }, [], null, 0),
      text: '```\n# not a heading',
      tallies: null,
      lines: [],
      build: null,
      now: 0,
    });
    expect(body).toContain('````\n```\n# not a heading\n````');
  });
});
