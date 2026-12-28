// The deny list (HOR-7469, accounts.ts deleteAccount): a banned account, or one marked for a ban wave, that deletes
// itself leaves its email address's and its Google and Discord users' HMACs behind, and none of them makes a new
// account; an ordinary account deleted signs up again. Run in Node on fakes.ts, Google and Discord faked (providers.ts).
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';
import { fakeProviders, signInWith } from './providers.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const GOOGLE = 'google-subject-48151623';
const DISCORD = '424242424242424242';

function setUp() {
  const server = testServer({ ADMIN_KEY });
  return { server, providers: fakeProviders(server) };
}

/** An account made by email code, with Google and Discord users linked by the same verified address. */
async function linked(s: ReturnType<typeof setUp>, address: string) {
  const first = await signIn(s.server, address, { session: 'bearer' });
  expect(first.status).toBe(200);
  for (const [provider, subject] of [['google', GOOGLE], ['discord', DISCORD]] as const) {
    const signed = await signInWith(s.server, s.providers, provider, { subject, email: address, verified: true });
    expect(signed.body?.account.id).toBe(first.body.account.id);
  }
  return { id: first.body.account.id, token: first.body.session.token! };
}

const deleteMe = (server: ReturnType<typeof testServer>, token: string) => server.call('DELETE', '/v1/me', { headers: { authorization: `Bearer ${token}` } });

/** Every row of every table D1 has, as text. */
function dump(server: ReturnType<typeof testServer>) {
  const tables = server.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  return JSON.stringify(tables.map(({ name }) => server.db.prepare(`SELECT * FROM "${name}"`).all()));
}

describe('the deny list', () => {
  it("keeps a banned account's email, Google and Discord off new accounts once it deletes itself, as HMACs alone", async () => {
    const s = setUp();
    const cheater = await linked(s, 'cheater@example.com');
    const ban = await s.server.call('POST', '/v1/admin/account/ban', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { account: cheater.id, reason: 'the test' } });
    expect(ban.status).toBe(200);
    // Banned, it can't play, but it can still delete itself with the session it has.
    expect((await deleteMe(s.server, cheater.token)).status).toBe(200);
    expect(s.server.db.prepare('SELECT kind FROM denied ORDER BY kind').all()).toEqual([{ kind: 'discord' }, { kind: 'email' }, { kind: 'google' }]);

    // The code request answers as for any address; the code's check makes no account.
    const asked = await s.server.call('POST', '/v1/auth/email/code', { body: { address: 'cheater@example.com', turnstile: 'pass' } });
    expect(asked.status).toBe(202);
    expect(await asked.json()).toEqual({ sent: true, expiresIn: 600, attempt: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    const again = await s.server.call('POST', '/v1/auth/email/verify', { body: { address: 'cheater@example.com', code: s.server.lastCode(), attempt: s.server.lastAttempt() } });
    expect(again.status).toBe(403);
    expect(await again.json()).toEqual({ error: 'banned', message: 'This account is closed.' });
    // Google's user, with no address or another; Discord's, with a new address; a new Google user with the address.
    expect((await signInWith(s.server, s.providers, 'google', { subject: GOOGLE })).back).toEqual({ error: 'banned' });
    expect((await signInWith(s.server, s.providers, 'discord', { subject: DISCORD, email: 'fresh@example.com', verified: true })).back).toEqual({ error: 'banned' });
    expect((await signInWith(s.server, s.providers, 'google', { subject: 'google-subject-new', email: 'cheater@example.com', verified: true })).back).toEqual({ error: 'banned' });
    // No account was made by any of them; anyone else signs up as ever.
    expect(s.server.db.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toEqual({ n: 0 });
    expect((await signIn(s.server, 'honest@example.com')).body.created).toBe(true);

    // Nothing in D1 holds the address or a provider's subject id, only their HMACs.
    const all = dump(s.server);
    for (const raw of ['cheater', 'example', GOOGLE, DISCORD, '48151623', '4242424242']) expect(all).not.toContain(raw);
  });

  it('keeps an account marked for a ban wave off too, its ban still waiting as it deletes itself', async () => {
    const s = setUp();
    const marked = await linked(s, 'marked@example.com');
    // A refused replay's mark (boardRows.ts markWave): the wave isn't applied yet, the account plays on, hidden.
    s.server.db.prepare("INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, 'softcore', '2026-11-16', 'the test', 0, NULL)").run(marked.id);
    s.server.db.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?").run(marked.id);
    expect((await deleteMe(s.server, marked.token)).status).toBe(200);
    expect((await signIn(s.server, 'marked@example.com')).status).toBe(403);
    expect((await signInWith(s.server, s.providers, 'discord', { subject: DISCORD })).back).toEqual({ error: 'banned' });
  });

  it("never denies staging's smoke account, whose fake runs' replays mark it for a wave on every smoke", async () => {
    const s = setUp();
    const smoke = await signIn(s.server, 'smoke@d2survivors.example', { session: 'bearer' });
    s.server.db.prepare("INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, 'softcore', '2026-11-16', 'the test', 0, NULL)").run(smoke.body.account.id);
    expect((await deleteMe(s.server, smoke.body.session.token!)).status).toBe(200);
    expect(s.server.db.prepare('SELECT COUNT(*) AS n FROM denied').get()).toEqual({ n: 0 });
    expect((await signIn(s.server, 'smoke@d2survivors.example')).status).toBe(200);
  });

  it('lets an ordinary account that deletes itself sign up again with the same address, Google and Discord', async () => {
    const s = setUp();
    const player = await linked(s, 'player@example.com');
    // Its wave's mark long applied and taken back by an unban: nothing waits.
    s.server.db.prepare("INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, 'softcore', '2026-11-16', 'the test', 0, 1)").run(player.id);
    expect((await deleteMe(s.server, player.token)).status).toBe(200);
    expect(s.server.db.prepare('SELECT COUNT(*) AS n FROM denied').get()).toEqual({ n: 0 });
    const again = await signIn(s.server, 'player@example.com');
    expect(again.status).toBe(200);
    expect(again.body.created).toBe(true);
    expect((await signInWith(s.server, s.providers, 'google', { subject: GOOGLE })).body?.created).toBe(true);
    expect((await signInWith(s.server, s.providers, 'discord', { subject: DISCORD })).body?.created).toBe(true);
  });
});

describe('the deny list, folded and lifted (HOR-7484)', () => {
  const admin = (s: ReturnType<typeof setUp>, path: string, body: Record<string, unknown>) =>
    s.server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { actor: 'test', ...body } });

  it("keeps a banned player's other spellings of the mailbox off new accounts: a +tag, Gmail's dots", async () => {
    const s = setUp();
    const cheater = await signIn(s.server, 'Cheat.Er+main@gmail.com', { session: 'bearer' });
    expect((await admin(s, '/account/ban', { account: cheater.body.account.id, reason: 'the test' })).status).toBe(200);
    expect((await deleteMe(s.server, cheater.body.session.token!)).status).toBe(200);
    for (const alias of ['cheater@gmail.com', 'c.h.e.a.t.e.r+2@googlemail.com', 'cheat.er+alt@gmail.com']) {
      expect((await signIn(s.server, alias)).status, alias).toBe(403);
    }
    // Another mailbox: an ordinary sign-up.
    expect((await signIn(s.server, 'cheater2@gmail.com')).status).toBe(200);
    // Elsewhere the dots are the address's own: cheat.er@example.com is not cheater@example.com.
    expect((await signIn(s.server, 'cheater@example.com')).status).toBe(200);
  });

  it('lifts an address or a Google or Discord user off it, by a moderator, logged without the id', async () => {
    const s = setUp();
    const player = await linked(s, 'honest@example.com');
    s.server.db.prepare("INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, 'softcore', '2026-11-16', 'a refusal found honest', 0, NULL)").run(player.id);
    expect((await deleteMe(s.server, player.token)).status).toBe(200);
    expect((await signIn(s.server, 'honest@example.com')).status).toBe(403);
    expect((await (await admin(s, '/undeny', { address: 'honest@example.com', reason: 'a replay bug' })).json()) as Record<string, number>).toEqual({ undenied: 1 });
    expect((await admin(s, '/undeny', { provider: 'google', subject: GOOGLE, reason: 'a replay bug' })).status).toBe(200);
    expect((await signIn(s.server, 'honest@example.com')).status).toBe(200);
    const log = s.server.db.prepare("SELECT reason FROM moderation WHERE action = 'undeny' ORDER BY id").all() as { reason: string }[];
    expect(log.map((l) => l.reason)).toEqual(['an address: a replay bug', 'a google user: a replay bug']);
    expect(JSON.stringify(log)).not.toContain('honest@example.com');
    expect((await admin(s, '/undeny', { reason: 'no id' })).status).toBe(400);
  });
});
