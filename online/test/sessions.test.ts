// Sessions off D1 (HOR-7592): an `s2` token names its account and an outer limit and is signed, the Worker checks that
// with no D1 call, and the account's two objects (one a mode) hold its sessions, their sliding 30 days and the
// account's state, so a playing call reads no session in D1. Sign-out, deletion and a ban still act on the very next
// call, a revocation or a sign-in that doesn't reach both objects fails, and `s1` tokens keep the D1 path. Run in Node
// on fakes.ts.
import { describe, expect, it, vi } from 'vitest';
import { hmacHex } from '../src/crypto.ts';
import { DAY } from '../src/limits.ts';
import { PENDING_FIRST_MS } from '../src/account.ts';
import { s1Token, signIn, testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const CLS = 'sorceress';
const SHOWN = { kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false };

/** A signed-in player with a bearer `s2` token, and the calls a game plays with. */
async function player(server = testServer({ ADMIN_KEY, SESSIONS_IN_OBJECTS: 'on' }), address = 'hero@example.com') {
  const { body } = await signIn(server, address, { session: 'bearer' });
  const token = body.session.token!;
  const as = (t: string) => ({ authorization: `Bearer ${t}` });
  const headers = as(token);
  const calls = (t = token) => ({
    load: (mode = 'softcore') => server.call('GET', `/v1/save/${mode}`, { headers: as(t) }),
    act: (base: number, actions: unknown[], mode = 'softcore') => server.call('POST', `/v1/save/${mode}/actions`, { headers: as(t), body: { base, actions } }),
    runs: (mode = 'softcore') => server.call('GET', `/v1/run/${mode}`, { headers: as(t) }),
    place: () => server.call('POST', '/v1/place', { headers: as(t) }),
    me: () => server.call('GET', '/v1/me', { headers: as(t) }),
    signOut: () => server.call('POST', '/v1/auth/sign-out', { headers: as(t) }),
    remove: () => server.call('DELETE', '/v1/me', { headers: as(t) }),
  });
  const admin = (path: string, body: Record<string, unknown>) => server.call('POST', `/v1/admin${path}`, { headers: as(ADMIN_KEY), body });
  return { server, id: body.account.id, token, headers, ...calls(), with: calls, admin };
}

/** The D1 statements `body` prepares. */
async function statementsOf(server: ReturnType<typeof testServer>, body: () => Promise<unknown>): Promise<string[]> {
  const prepare = vi.spyOn(server.env.DB, 'prepare');
  try {
    await body();
    return prepare.mock.calls.map(([sql]) => sql as string);
  } finally {
    prepare.mockRestore();
  }
}

/** An `s2` token signed with the server's key, whatever it names: what only the server can make. */
async function signed(server: ReturnType<typeof testServer>, body: string) {
  return `${body}.${(await hmacHex(server.env.SESSION_KEY, `session:${body}`)).slice(0, 32)}`;
}

describe('an s2 session (HOR-7592)', () => {
  it('works on every playing call with no D1 session read', async () => {
    const p = await player();
    const statuses: number[] = [];
    const statements = await statementsOf(p.server, async () => {
      statuses.push((await p.load()).status, (await p.load('hardcore')).status, (await p.place()).status, (await p.act(0, [SHOWN])).status);
      statuses.push((await p.runs()).status, (await p.runs('hardcore')).status, (await p.me()).status);
    });
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200]);
    // Not one read (or write) of D1's sessions: the objects checked them. /v1/me reads the account's row for its screen.
    expect(statements.filter((sql) => /\bsessions\b/i.test(sql))).toEqual([]);
    expect(statements.filter((sql) => /FROM accounts/.test(sql)).length).toBeLessThanOrEqual(1);
  });

  it("slides as D1's did: renewed a day after its last renewal, in D1 and both objects, refused 30 days after its last use", async () => {
    const p = await player();
    p.server.advance(2 * DAY);
    const renewed = await statementsOf(p.server, async () => expect((await p.load()).status).toBe(200));
    expect(renewed.filter((sql) => /UPDATE sessions SET expires/.test(sql))).toHaveLength(1);
    const ends = [...p.server.accounts.objects.values()].map(({ storage }) => (storage.db.prepare('SELECT expires FROM auth_sessions').get() as { expires: number }).expires);
    expect(new Set(ends).size).toBe(1);
    expect(ends[0]).toBe(p.server.now + 30 * DAY);
    // Used again within the day: nothing renewed.
    p.server.advance(DAY / 2);
    expect((await statementsOf(p.server, () => p.load('hardcore'))).filter((sql) => /sessions/.test(sql))).toEqual([]);
    // Unused for 30 days: gone in both.
    p.server.advance(31 * DAY);
    expect((await p.load()).status).toBe(401);
    expect((await p.load('hardcore')).status).toBe(401);
  });

  it('refuses a forged, tampered or expired token, and one the objects never held', async () => {
    const p = await player();
    const other = await player(p.server, 'other@example.com');
    const [kind, account, until, random, sig] = p.token.split('.');
    const refused = async (token: string) => {
      for (const call of [() => p.with(token).load(), () => p.with(token).load('hardcore'), () => p.with(token).place(), () => p.with(token).me()]) expect((await call()).status).toBe(401);
    };
    // Tampered: another account named, a later limit, a character of its random part, its signature.
    await refused([kind, other.id, until, random, sig].join('.'));
    await refused([kind, account, String(Number(until) + DAY), random, sig].join('.'));
    await refused([kind, account, until, `${random.slice(0, -1)}${random.endsWith('A') ? 'B' : 'A'}`, sig].join('.'));
    await refused(`${p.token.slice(0, -1)}${p.token.endsWith('0') ? '1' : '0'}`);
    // Forged: made up, with no key; garbled; an extra part.
    await refused(`s2.${p.id}.${until}.${'x'.repeat(43)}.${'0'.repeat(32)}`);
    await refused('s2.nonsense');
    await refused(await signed(p.server, `s2.${p.id}.${until}.${random}.extra`));
    // Signed, but a session no object holds: refused there.
    await refused(await signed(p.server, `s2.${p.id}.${until}.${'y'.repeat(43)}`));
    // Past its outer limit: refused by the Worker itself, its signature right.
    await refused(await signed(p.server, `s2.${p.id}.${p.server.now - 1}.${random}`));
    // Its own: still good, and the other player's too.
    expect((await p.load()).status).toBe(200);
    expect((await other.load()).status).toBe(200);
  });

  it('runs out at its outer limit, a year from its sign-in, however much it was used', async () => {
    const p = await player();
    for (let day = 0; day < 364; day += 20) {
      p.server.advance(20 * DAY);
      if (day + 20 < 365) expect((await p.load()).status).toBe(200);
    }
    p.server.advance(30 * DAY);
    expect((await p.load()).status).toBe(401);
  });
});

describe('revoking an s2 session acts on the very next call (HOR-7592)', () => {
  it('sign-out: refused in both objects at once', async () => {
    const p = await player();
    expect((await p.load()).status).toBe(200);
    expect((await p.signOut()).status).toBe(200);
    for (const call of [() => p.load(), () => p.load('hardcore'), () => p.place(), () => p.runs('hardcore'), () => p.me()]) expect((await call()).status).toBe(401);
    // Another session of the account goes on.
    const again = await player(p.server);
    expect((await again.load('hardcore')).status).toBe(200);
  });

  it('a ban and an unban, by a moderator and by a wave', async () => {
    const p = await player();
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBe(200);
    for (const call of [() => p.load(), () => p.load('hardcore'), () => p.place(), () => p.act(0, [SHOWN])]) expect((await call()).status).toBe(403);
    expect((await p.admin('/account/unban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await p.load('hardcore')).status).toBe(200);
    // A wave's ban (moderation.ts applyWaves).
    p.server.db.prepare('INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, ?, ?, ?, ?, NULL)').run(p.id, 'hardcore', '2026-11-02', 'a replay refused', p.server.now);
    expect((await p.admin('/waves/apply', { reason: 'weekly' })).status).toBe(200);
    expect((await p.load()).status).toBe(403);
    expect((await p.load('hardcore')).status).toBe(403);
  });

  it('a hidden account plays, as before; a ban set before a sign-in read its state is never undone by it', async () => {
    const p = await player();
    expect((await p.admin('/account/hide', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await p.load()).status).toBe(200);
    // A sign-in that read "active" a moment before the ban writes its session after it: the ban holds (the later time).
    for (const { storage } of p.server.accounts.objects.values()) storage.db.prepare("UPDATE auth_state SET state = 'banned', at = ?").run(p.server.now + 1);
    const late = await player(p.server);
    expect((await late.load()).status).toBe(403);
  });

  it('deletion: every session refused at once, and the objects never made again', async () => {
    const p = await player();
    const desk = await player(p.server);
    expect((await p.remove()).status).toBe(200);
    for (const who of [p, desk]) for (const call of [() => who.load(), () => who.load('hardcore'), () => who.place(), () => who.me()]) expect((await call()).status).toBe(401);
    // Asked directly, by any call, each object answers as signed out and makes nothing.
    for (const [name, { storage }] of p.server.accounts.objects) {
      if (!name.startsWith(p.id)) continue;
      const stub = p.server.env.ACCOUNTS.get(p.server.env.ACCOUNTS.idFromName(name));
      for (const op of ['state', 'load', 'runState']) {
        const answer = await stub.fetch('https://account.internal/', { method: 'POST', body: JSON.stringify({ op, mode: name.split(':')[1], account: { id: p.id, created: 1 } }) });
        expect(answer.status).toBe(401);
      }
      const added = await stub.fetch('https://account.internal/', { method: 'POST', body: JSON.stringify({ op: 'sessionAdd', session: { id: 'x', expires: p.server.now + DAY }, state: 'active', at: p.server.now, mode: name.split(':')[1], account: { id: p.id, created: 1 } }) });
      expect(added.status).toBe(401);
      expect(storage.tables()).toEqual(['auth_deleted']);
    }
  });
});

describe('a revocation or a sign-in that fails on one object (HOR-7592)', () => {
  it('a sign-out that fails on one object fails the call, leaves no working session, and is done when tried again', async () => {
    const p = await player();
    const hardcore = `${p.id}:hardcore`;
    p.server.accounts.failing.set(hardcore, null);
    const cut = await p.signOut();
    expect(cut.status).toBeGreaterThanOrEqual(500);
    // Refused where it was revoked, and the object that failed answers nothing while it does.
    expect((await p.load()).status).toBe(401);
    expect((await p.load('hardcore')).status).toBeGreaterThanOrEqual(500);
    // D1 still holds it, so the same sign-out can be tried again; done, it's refused everywhere.
    expect(p.server.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 1 });
    p.server.accounts.failing.delete(hardcore);
    expect((await p.signOut()).status).toBe(200);
    expect((await p.load('hardcore')).status).toBe(401);
    expect(p.server.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });

  it('a ban that fails on one object fails the call, and is done when tried again; a wave tries it again itself', async () => {
    const p = await player();
    const hardcore = `${p.id}:hardcore`;
    p.server.accounts.failing.set(hardcore, null);
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBeGreaterThanOrEqual(500);
    expect((await p.load()).status).toBe(403);
    p.server.accounts.failing.delete(hardcore);
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await p.load('hardcore')).status).toBe(403);
    // A wave whose write fails on one object: its mark stays unapplied, and the next wave tells the objects though D1
    // says banned already.
    const q = await player(p.server, 'waved@example.com');
    p.server.db.prepare('INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, ?, ?, ?, ?, NULL)').run(q.id, 'softcore', '2026-11-02', 'a replay refused', p.server.now);
    p.server.accounts.failing.set(`${q.id}:hardcore`, new Set(['setState']));
    await p.admin('/waves/apply', { reason: 'weekly' });
    expect((await q.load()).status).toBe(403);
    expect((await q.load('hardcore')).status).toBe(200);
    expect(p.server.db.prepare('SELECT applied FROM ban_waves WHERE account = ?').get(q.id)).toEqual({ applied: null });
    p.server.accounts.failing.delete(`${q.id}:hardcore`);
    expect(((await (await p.admin('/waves/apply', { reason: 'weekly' })).json()) as { banned: string[] }).banned).toEqual([q.id]);
    expect((await q.load('hardcore')).status).toBe(403);
  });

  it('a sign-in whose write to an object fails fails the sign-in: no token, no session left in D1 or the other object', async () => {
    const server = testServer({ ADMIN_KEY, SESSIONS_IN_OBJECTS: 'on' });
    const first = await player(server);
    server.accounts.failing.set(`${first.id}:hardcore`, new Set(['sessionAdd']));
    const { status, body } = await signIn(server, 'hero@example.com', { session: 'bearer' });
    expect(status).toBeGreaterThanOrEqual(500);
    expect(body.session?.token).toBeUndefined();
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 1 });
    const softcore = server.accounts.objects.get(`${first.id}:softcore`)!.storage;
    expect(softcore.db.prepare('SELECT COUNT(*) AS n FROM auth_sessions').get()).toEqual({ n: 1 });
    // Back, it signs in.
    server.accounts.failing.delete(`${first.id}:hardcore`);
    const again = await player(server);
    expect((await again.load('hardcore')).status).toBe(200);
  });
});

describe('an s1 token (before HOR-7592)', () => {
  it('still works on every call, by the D1 path, and signs out', async () => {
    const p = await player();
    const old = p.with(await s1Token(p.server, p.id));
    const statements = await statementsOf(p.server, async () => {
      expect([(await old.load()).status, (await old.load('hardcore')).status, (await old.place()).status, (await old.act(0, [SHOWN])).status, (await old.me()).status]).toEqual([200, 200, 200, 200, 200]);
    });
    expect(statements.filter((sql) => /FROM sessions/.test(sql)).length).toBeGreaterThanOrEqual(5);
    // A ban acts on it as before.
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await old.load()).status).toBe(403);
    expect((await p.admin('/account/unban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await old.signOut()).status).toBe(200);
    expect((await old.load()).status).toBe(401);
    // The s2 session beside it goes on.
    expect((await p.load()).status).toBe(200);
  });
});

describe("a revocation the sibling object doesn't take: kept, and given again on the alarm (HOR-7592)", () => {
  const pending = (storage: { db: { prepare(sql: string): { get(): unknown } }; tables(): string[] }) =>
    storage.tables().includes('auth_pending') ? (storage.db.prepare('SELECT COUNT(*) AS n FROM auth_pending').get() as { n: number }).n : 0;

  it('a sign-out: the session works in the sibling till the alarm gives it again, then is refused there', async () => {
    const p = await player();
    const hardcore = `${p.id}:hardcore`;
    const softcore = p.server.accounts.objects.get(`${p.id}:softcore`)!.storage;
    p.server.accounts.failing.set(hardcore, new Set(['sessionEnd']));
    expect((await p.signOut()).status).toBeGreaterThanOrEqual(500);
    expect((await p.load()).status).toBe(401);
    // The sibling's write failed: the session still works there, and the object that took it keeps it, its alarm set.
    expect((await p.load('hardcore')).status).toBe(200);
    expect(pending(softcore)).toBe(1);
    expect(softcore.alarm).toBe(p.server.now + PENDING_FIRST_MS);
    // The alarm fires while the sibling still refuses: kept, and given again twice as late.
    p.server.advance(PENDING_FIRST_MS);
    await p.server.fireAlarms();
    expect((await p.load('hardcore')).status).toBe(200);
    expect(softcore.alarm).toBe(p.server.now + 2 * PENDING_FIRST_MS);
    // The sibling back: the alarm fires, the retry lands, the session is refused there.
    p.server.accounts.failing.delete(hardcore);
    p.server.advance(2 * PENDING_FIRST_MS);
    await p.server.fireAlarms();
    expect((await p.load('hardcore')).status).toBe(401);
    expect(pending(softcore)).toBe(0);
    expect(softcore.alarm).toBeNull();
  });

  it('a ban: refused in the sibling once the alarm gives it again', async () => {
    const p = await player();
    const hardcore = `${p.id}:hardcore`;
    p.server.accounts.failing.set(hardcore, new Set(['setState']));
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBeGreaterThanOrEqual(500);
    expect((await p.load()).status).toBe(403);
    expect((await p.load('hardcore')).status).toBe(200);
    p.server.accounts.failing.delete(hardcore);
    p.server.advance(PENDING_FIRST_MS);
    await p.server.fireAlarms();
    expect((await p.load('hardcore')).status).toBe(403);
  });

  it('a deletion: the sibling deleted once the alarm gives it again, nothing made there after', async () => {
    const p = await player();
    const hardcore = `${p.id}:hardcore`;
    p.server.accounts.failing.set(hardcore, new Set(['delete']));
    expect((await p.remove()).status).toBeGreaterThanOrEqual(500);
    expect((await p.load()).status).toBe(401);
    expect((await p.load('hardcore')).status).toBe(200);
    p.server.accounts.failing.delete(hardcore);
    p.server.advance(PENDING_FIRST_MS);
    await p.server.fireAlarms();
    expect((await p.load('hardcore')).status).toBe(401);
    expect(p.server.accounts.objects.get(hardcore)!.storage.tables()).toEqual(['auth_deleted']);
    // The deletion tried again finishes D1's part: the account is gone.
    expect((await p.remove()).status).toBe(200);
    expect(p.server.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE id = ?').get(p.id)).toEqual({ n: 0 });
  });

  it('the Softcore object unreachable: the Hardcore one takes it, and its own alarm gives it to Softcore', async () => {
    const p = await player();
    const softcoreName = `${p.id}:softcore`;
    const hardcore = p.server.accounts.objects.get(`${p.id}:hardcore`)!.storage;
    p.server.accounts.failing.set(softcoreName, null);
    expect((await p.signOut()).status).toBeGreaterThanOrEqual(500);
    expect((await p.load('hardcore')).status).toBe(401);
    expect(pending(hardcore)).toBe(1);
    p.server.accounts.failing.delete(softcoreName);
    expect((await p.load()).status).toBe(200);
    p.server.advance(PENDING_FIRST_MS);
    await p.server.fireAlarms();
    expect((await p.load()).status).toBe(401);
    expect(pending(hardcore)).toBe(0);
  });
});

describe('the setting, SESSIONS_IN_OBJECTS (HOR-7592)', () => {
  it('off (the default): sign-in hands out s1 and writes no object; every call reads its session in D1, as before', async () => {
    const server = testServer({ ADMIN_KEY });
    const { body } = await signIn(server, 'hero@example.com', { session: 'bearer' });
    const token = body.session.token!;
    expect(token.startsWith('s1.')).toBe(true);
    const objects = () => [...server.accounts.objects.values()].flatMap(({ storage }) => storage.tables().filter((t) => t.startsWith('auth_')));
    expect(objects()).toEqual([]);
    const headers = { authorization: `Bearer ${token}` };
    const statements = await statementsOf(server, async () => {
      expect((await server.call('GET', '/v1/save/softcore', { headers })).status).toBe(200);
    });
    expect(statements.filter((sql) => /FROM sessions/.test(sql))).toHaveLength(1);
    // Signed out in D1 alone: no object holds an s1 session.
    expect((await server.call('POST', '/v1/auth/sign-out', { headers })).status).toBe(200);
    expect((await server.call('GET', '/v1/save/softcore', { headers })).status).toBe(401);
    expect(objects()).toEqual([]);
  });

  it('turned off, an s2 session from when it was on is read in D1 and still revoked at once; on again, the objects hold it', async () => {
    const p = await player();
    p.server.env.SESSIONS_IN_OBJECTS = '';
    const statements = await statementsOf(p.server, async () => {
      expect([(await p.load()).status, (await p.load('hardcore')).status, (await p.place()).status, (await p.me()).status]).toEqual([200, 200, 200, 200]);
    });
    expect(statements.filter((sql) => /FROM sessions/.test(sql)).length).toBeGreaterThanOrEqual(4);
    // A ban while off acts on it in D1 at once, and reaches the objects too, so turned on again it holds there.
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await p.load()).status).toBe(403);
    p.server.env.SESSIONS_IN_OBJECTS = 'on';
    expect((await p.load('hardcore')).status).toBe(403);
    expect((await p.admin('/account/unban', { account: p.id, reason: 'the test' })).status).toBe(200);
    expect((await p.load('hardcore')).status).toBe(200);
    // Signed out while off: refused in D1 and in the objects.
    p.server.env.SESSIONS_IN_OBJECTS = 'off';
    expect((await p.signOut()).status).toBe(200);
    expect((await p.load()).status).toBe(401);
    p.server.env.SESSIONS_IN_OBJECTS = 'on';
    expect((await p.load()).status).toBe(401);
    expect((await p.load('hardcore')).status).toBe(401);
  });

  it("a renewal an object missed (renewed in D1 alone while off) is taken from D1 once, not refused", async () => {
    const p = await player();
    p.server.env.SESSIONS_IN_OBJECTS = '';
    // Played for 40 days with the setting off: D1 renews it, the objects never hear.
    for (let day = 0; day < 40; day += 5) {
      p.server.advance(5 * DAY);
      expect((await p.load()).status).toBe(200);
    }
    p.server.env.SESSIONS_IN_OBJECTS = 'on';
    const first = await statementsOf(p.server, async () => expect((await p.load()).status).toBe(200));
    expect(first.filter((sql) => /FROM sessions/.test(sql))).toHaveLength(1);
    // Taken: the next call reads no session in D1.
    const next = await statementsOf(p.server, async () => expect((await p.load()).status).toBe(200));
    expect(next.filter((sql) => /\bsessions\b/.test(sql))).toEqual([]);
  });
});

describe("an s2 session and the beta's invite gate (HOR-7592, HOR-7814)", () => {
  it('refused till a code is redeemed, then plays; a revoked code refuses its next call', async () => {
    const p = await player(testServer({ ADMIN_KEY, SESSIONS_IN_OBJECTS: 'on', INVITES: 'on' }), 'tester@example.com');
    expect(p.token.startsWith('s2.')).toBe(true);
    const refused = async (status: number, error?: string) => {
      for (const call of [() => p.load(), () => p.load('hardcore'), () => p.place(), () => p.me()]) {
        const answer = await call();
        expect(answer.status).toBe(status);
        if (error) expect(((await answer.json()) as { error: string }).error).toBe(error);
      }
    };
    await refused(403, 'invite_needed');
    const made = await p.admin('/invites/new', { count: 1, reason: 'testers' });
    const [{ code, n }] = ((await made.json()) as { made: { n: number; code: string }[] }).made;
    expect((await p.server.call('POST', '/v1/me/invite', { headers: p.headers, body: { code } })).status).toBe(200);
    await refused(200);
    expect((await p.admin('/invites/revoke', { invite: n, reason: 'the test' })).status).toBe(200);
    await refused(403, 'invite_needed');
  });
});

describe("sign-in's D1 statements (HOR-7592)", () => {
  it('a first sign-up checks its code in 8 statements with a name (14 before), 7 without (11), a sign-in in 6 (8)', async () => {
    const server = testServer({ ADMIN_KEY });
    const verify = async (address: string, extra: Record<string, unknown> = {}) => {
      const asked = await server.call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'pass' } });
      expect(asked.status).toBe(202);
      let status = 0;
      const statements = await statementsOf(server, async () => {
        status = (await server.call('POST', '/v1/auth/email/verify', { body: { address, code: server.lastCode(), attempt: server.lastAttempt(), ...extra } })).status;
      });
      expect(status).toBe(200);
      return statements;
    };
    // The answers counted (opsCheck.ts) go to D1 a minute later, after the answer: not the sign-in's.
    const own = (statements: string[]) => statements.filter((sql) => !/\banswers\b|ops_/i.test(sql));
    expect(own(await verify('new@example.com', { name: 'Newcomer' }))).toHaveLength(8);
    expect(own(await verify('nameless@example.com'))).toHaveLength(7);
    expect(own(await verify('new@example.com'))).toHaveLength(6);
  });
});

describe("the lead's review of 17 Nov (HOR-7592)", () => {
  it('a ban that started before a sign-in but wrote D1 after its read still holds: ordered by D1, not by clocks', async () => {
    const p = await player();
    const softcore = `${p.id}:softcore`;
    // The second sign-in reads "active", then its write to the objects waits at the door while a ban, timed a second
    // before that sign-in, writes D1 and tells the objects.
    let banned = false;
    p.server.accounts.before.set(softcore, async (op) => {
      if (op !== 'sessionAdd' || banned) return;
      banned = true;
      p.server.advance(-1000);
      expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBe(200);
      p.server.advance(1000);
    });
    const { status, body } = await signIn(p.server, 'hero@example.com', { session: 'bearer' });
    p.server.accounts.before.delete(softcore);
    expect([status, banned]).toEqual([200, true]);
    // The late sign-in's "active" never undid the ban, in either object.
    const late = p.with(body.session.token!);
    expect([(await late.load()).status, (await late.load('hardcore')).status, (await p.load()).status]).toEqual([403, 403, 403]);
    for (const [name, { storage }] of p.server.accounts.objects) if (name.startsWith(p.id)) expect(storage.db.prepare('SELECT state FROM auth_state').get()).toEqual({ state: 'banned' });
  });

  it('a ban whose object write fails is in the moderation log all the same, and so is a wave that tells the objects again', async () => {
    const p = await player();
    const lines = () => p.server.db.prepare("SELECT action, reason FROM moderation WHERE account = ? AND action = 'ban'").all(p.id) as { reason: string }[];
    p.server.accounts.failing.set(`${p.id}:softcore`, null);
    p.server.accounts.failing.set(`${p.id}:hardcore`, null);
    expect((await p.admin('/account/ban', { account: p.id, reason: 'the test' })).status).toBeGreaterThanOrEqual(500);
    expect(lines()).toHaveLength(1);
    // A wave marking it while its objects are still out: banned in D1 already, the wave tells them again and logs it.
    p.server.db.prepare('INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, ?, ?, ?, ?, NULL)').run(p.id, 'softcore', '2026-11-02', 'a replay refused', p.server.now);
    p.server.accounts.failing.clear();
    expect(((await (await p.admin('/waves/apply', { reason: 'weekly' })).json()) as { banned: string[] }).banned).toEqual([p.id]);
    expect(lines()).toHaveLength(2);
    expect(lines()[1].reason).toContain('told again');
    expect((await p.load('hardcore')).status).toBe(403);
  });

  it("a sign-out in one mode while the other renews the same session: neither object waits on the other in its turn", async () => {
    const p = await player();
    const [softcore, hardcore] = [`${p.id}:softcore`, `${p.id}:hardcore`];
    p.server.advance(2 * DAY);
    // Hardcore renews the session and tells Softcore; that word is held at Softcore's door till the sign-out, sent
    // meanwhile, has reached Hardcore from Softcore.
    let signedOut: Promise<Response> | null = null;
    let reached!: () => void;
    const hardcoreHeard = new Promise<void>((resolve) => (reached = resolve));
    p.server.accounts.before.set(hardcore, (op) => {
      if (op === 'sessionEnd') reached();
    });
    p.server.accounts.before.set(softcore, async (op) => {
      if (op !== 'sessionRenew' || signedOut) return;
      signedOut = p.signOut();
      await hardcoreHeard;
    });
    const stuck = new Promise<'stuck'>((resolve) => setTimeout(() => resolve('stuck'), 2000));
    const loaded = await Promise.race([p.load('hardcore'), stuck]);
    expect(loaded).not.toBe('stuck');
    expect((loaded as Response).status).toBe(200);
    expect(await Promise.race([signedOut!.then((answer) => answer.status), stuck])).toBe(200);
    p.server.accounts.before.clear();
    expect([(await p.load()).status, (await p.load('hardcore')).status]).toEqual([401, 401]);
  });

  it('D1 failing as an object asks it about a session past its time there: 503, and the session kept', async () => {
    const p = await player();
    // Both objects think the session ran out; D1's directory holds it for 30 days more.
    for (const [name, { storage }] of p.server.accounts.objects) if (name.startsWith(p.id)) storage.db.prepare('UPDATE auth_sessions SET expires = ?').run(p.server.now - 1);
    const prepare = p.server.env.DB.prepare.bind(p.server.env.DB);
    const spy = vi.spyOn(p.server.env.DB, 'prepare').mockImplementation((sql: string) => {
      if (/FROM sessions WHERE id/.test(sql)) throw new Error('D1_ERROR: the network connection was lost');
      return prepare(sql);
    });
    const refused = await p.load();
    spy.mockRestore();
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([503, 'unavailable']);
    // Kept: D1 back, the session is taken from it and plays.
    expect((await p.load()).status).toBe(200);
    expect((await p.load('hardcore')).status).toBe(200);
  });
});
