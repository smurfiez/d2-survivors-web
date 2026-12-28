// Sign-in with Google and Discord (HOR-7092, online/src/oauth.ts), run in Node on fakes.ts with both providers faked
// (providers.ts): the whole way there and back, PKCE and the state refused when wrong, linking by a verified email
// alone, the limits, and delete my account.
import { describe, expect, it } from 'vitest';
import { sha256Url } from '../src/crypto.ts';
import { signIn, testServer } from './fakes.ts';
import { fakeProviders, handedBack, signInWith, startWith } from './providers.ts';

const rows = (server: ReturnType<typeof testServer>, table: string) => (server.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

function setUp() {
  const server = testServer();
  return { server, providers: fakeProviders(server) };
}

describe('the start', () => {
  it('sends the browser to Google with PKCE, a state, a nonce and this host\'s callback, and marks the browser', async () => {
    const { server } = setUp();
    const start = await startWith(server, 'google');
    expect(start.answer.status).toBe(302);
    const url = new URL(start.location);
    expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const p = Object.fromEntries(url.searchParams);
    expect(p).toMatchObject({
      response_type: 'code',
      client_id: 'google-client.apps.googleusercontent.com',
      redirect_uri: 'https://api-staging.d2survivors.example/auth/google/callback',
      scope: 'openid email',
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    expect(p.state).toMatch(/^[\w-]{43}$/);
    expect(p.code_challenge).toMatch(/^[\w-]{43}$/);
    expect(p.nonce).toMatch(/^[\w-]{22}$/);
    const cookie = start.answer.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-d2s-signin=[\w-]{43}; /);
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=600']) expect(cookie).toContain(part);
    // Kept as hashes and the verifier, nothing of the game's page but where it waits.
    const kept = server.db.prepare('SELECT * FROM oauth_starts').get() as Record<string, string>;
    expect(kept.id).not.toContain(p.state);
    expect(kept.target).toBe('web:http://localhost:5173/');
    expect(await sha256Url(kept.verifier)).toBe(p.code_challenge);
  });

  it("sends it to Discord asking for identify and email alone", async () => {
    const { server } = setUp();
    const url = new URL((await startWith(server, 'discord')).location);
    expect(`${url.origin}${url.pathname}`).toBe('https://discord.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: '1234567890',
      redirect_uri: 'https://api-staging.d2survivors.example/auth/discord/callback',
      scope: 'identify email',
      code_challenge_method: 'S256',
    });
  });

  it("refuses a page of a site it doesn't serve, a port below 1024 and a start without the game's challenge", async () => {
    const { server } = setUp();
    for (const to of ['https://evil.example/', 'desktop:80', 'javascript:alert(1)', 'https://user:pw@d2survivors.example/']) {
      const start = await startWith(server, 'google', to);
      expect(start.answer.status).toBe(400);
      expect(start.answer.headers.get('content-type')).toContain('text/html');
    }
    const bare = await server.call('GET', '/auth/google/start?to=https://d2survivors.example/');
    expect(bare.status).toBe(400);
    expect(rows(server, 'oauth_starts')).toBe(0);
  });

  it('is no call where the provider has no app', async () => {
    const server = testServer({ DISCORD_CLIENT_ID: '', DISCORD_CLIENT_SECRET: '' });
    expect((await startWith(server, 'discord')).answer.status).toBe(404);
    expect((await server.call('GET', '/auth/discord/callback?state=x')).status).toBe(404);
    expect((await server.call('POST', '/auth/google/start')).status).toBe(405);
  });

  it("counts against no limit of the codes': the provider is its gate (HOR-7484)", async () => {
    const { server } = setUp();
    // A roomful behind one address (a PC bang), past the 20 codes an hour it may ask for: each sent on.
    for (let i = 0; i < 30; i++) expect((await startWith(server, i % 2 ? 'google' : 'discord')).answer.status).toBe(302);
    // And the address's code requests are its own still.
    expect((await server.call('POST', '/v1/auth/email/code', { body: { address: 'pcbang@example.com', turnstile: 'pass' } })).status).toBe(202);
  });
});

describe('the way back', () => {
  it('signs a new Google user in on the website: an account made once, a session as the cookie', async () => {
    const { server, providers } = setUp();
    const first = await signInWith(server, providers, 'google', { subject: 'g-100', email: 'player@example.com', verified: true });
    expect(first.status).toBe(200);
    expect(first.body!.created).toBe(true);
    expect(first.body!.account).toMatchObject({ name: null, state: 'active' });
    expect(first.body!.session.token).toBeUndefined();
    expect(first.cookie).toMatch(/^__Host-d2s-session=s1\./);
    const me = await server.call('GET', '/v1/me', { headers: { cookie: first.cookie } });
    expect(me.status).toBe(200);
    expect([...server.accounts.objects.keys()].sort()).toEqual([`${first.body!.account.id}:hardcore`, `${first.body!.account.id}:softcore`]);

    const again = await signInWith(server, providers, 'google', { subject: 'g-100', email: 'player@example.com', verified: true });
    expect(again.body!.created).toBe(false);
    expect(again.body!.account.id).toBe(first.body!.account.id);
    // The same Google user changed its address: still its account.
    const moved = await signInWith(server, providers, 'google', { subject: 'g-100', email: 'new@example.com', verified: true });
    expect(moved.body!.account.id).toBe(first.body!.account.id);
    expect(rows(server, 'accounts')).toBe(1);
    expect(rows(server, 'identities')).toBe(1);
  });

  it("goes back to the page that started it, its path kept, and stores no email or provider's word but the subject", async () => {
    const { server, providers } = setUp();
    const start = await startWith(server, 'google', 'https://d2survivors.example/next/?class=sorceress#x');
    const callback = await server.call('GET', providers.consent(start.location, { subject: 'g-7', email: 'quiet@example.com', verified: true }), { headers: { cookie: start.cookie } });
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toMatch(/^https:\/\/d2survivors\.example\/next\/#d2s-signin=[\w-]{43}$/);
    expect(callback.headers.get('referrer-policy')).toBe('no-referrer');
    const dump = JSON.stringify(['accounts', 'identities', 'oauth_starts', 'oauth_handoffs', 'sessions', 'limits'].map((table) => server.db.prepare(`SELECT * FROM ${table}`).all()));
    expect(dump).not.toContain('quiet');
    expect(dump).not.toContain('example');
    expect(server.db.prepare('SELECT provider, subject FROM identities').all()).toEqual([{ provider: 'google', subject: 'g-7' }]);
  });

  it("signs the desktop app in by its loopback port, with a bearer token, through Discord", async () => {
    const { server, providers } = setUp();
    const desk = await signInWith(server, providers, 'discord', { subject: '80351110224678912', email: 'nelly@example.com', verified: true }, { to: 'desktop:53682', session: 'bearer' });
    expect(desk.status).toBe(200);
    expect(desk.body!.session.token).toMatch(/^s1\./);
    const me = await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${desk.body!.session.token}` } });
    expect(me.status).toBe(200);
    // The code went to the app's loopback server.
    const start = await startWith(server, 'discord', 'desktop:53682');
    const callback = await server.call('GET', providers.consent(start.location, { subject: '80351110224678912' }), { headers: { cookie: start.cookie } });
    expect(callback.headers.get('location')).toMatch(/^http:\/\/127\.0\.0\.1:53682\/d2s-signin\?code=[\w-]{43}$/);
  });

  it('sends the game back a reason when the player says no, and when the provider fails', async () => {
    const { server, providers } = setUp();
    const start = await startWith(server, 'discord');
    const no = await server.call('GET', providers.refuse(start.location), { headers: { cookie: start.cookie } });
    expect(handedBack(no.headers.get('location')!)).toEqual({ error: 'cancelled' });
    const desk = await startWith(server, 'google', 'desktop:40000');
    const broken = await server.call('GET', `/auth/google/callback?state=${new URL(desk.location).searchParams.get('state')}&code=not-a-code`, { headers: { cookie: desk.cookie } });
    expect(broken.headers.get('location')).toBe('http://127.0.0.1:40000/d2s-signin?error=failed');
    expect(rows(server, 'accounts')).toBe(0);
  });

  it('sends a banned account back refused', async () => {
    const { server, providers } = setUp();
    const first = await signInWith(server, providers, 'google', { subject: 'g-bad' });
    server.db.prepare("UPDATE accounts SET state = 'banned' WHERE id = ?").run(first.body!.account.id);
    const again = await signInWith(server, providers, 'google', { subject: 'g-bad' });
    expect(again.back).toEqual({ error: 'banned' });
  });
});

describe('PKCE and the state, refused when wrong', () => {
  it("sends the provider the start's own verifier, and fails when it's another", async () => {
    const { server, providers } = setUp();
    const start = await startWith(server, 'google');
    server.db.prepare('UPDATE oauth_starts SET verifier = ?').run('x'.repeat(64));
    const callback = await server.call('GET', providers.consent(start.location, { subject: 'g-1' }), { headers: { cookie: start.cookie } });
    expect(handedBack(callback.headers.get('location')!)).toEqual({ error: 'failed' });
    expect(providers.exchanged.at(-1)).toEqual({ provider: 'google', verifier: 'x'.repeat(64) });
    expect(rows(server, 'accounts')).toBe(0);
  });

  it("refuses a state it never made, one used already, one past its 10 minutes and another provider's", async () => {
    const { server, providers } = setUp();
    const unknown = await server.call('GET', `/auth/google/callback?state=${'A'.repeat(43)}&code=abc`);
    expect(unknown.status).toBe(400);
    expect(await unknown.text()).toContain('다시 시도하세요');

    const used = await startWith(server, 'google');
    const path = providers.consent(used.location, { subject: 'g-2' });
    expect((await server.call('GET', path, { headers: { cookie: used.cookie } })).status).toBe(302);
    expect((await server.call('GET', path, { headers: { cookie: used.cookie } })).status).toBe(400);

    const late = await startWith(server, 'google');
    server.advance(10 * 60_000);
    expect((await server.call('GET', providers.consent(late.location, { subject: 'g-3' }), { headers: { cookie: late.cookie } })).status).toBe(400);

    const google = await startWith(server, 'google');
    const crossed = providers.consent(google.location, { subject: 'g-4' }).replace('/auth/google/', '/auth/discord/');
    expect((await server.call('GET', crossed, { headers: { cookie: google.cookie } })).status).toBe(400);
    expect(rows(server, 'accounts')).toBe(1);
  });

  it('refuses a callback in a browser other than the one that started it', async () => {
    const { server, providers } = setUp();
    const start = await startWith(server, 'discord');
    const path = providers.consent(start.location, { subject: '42' });
    const other = await startWith(server, 'discord');
    expect(other.cookie).not.toBe(start.cookie);
    for (const headers of [{}, { cookie: other.cookie }] as Record<string, string>[]) {
      const fresh = await startWith(server, 'discord');
      const answer = await server.call('GET', providers.consent(fresh.location, { subject: '42' }), { headers });
      expect(answer.status).toBe(403);
    }
    expect(rows(server, 'accounts')).toBe(0);
    // The browser that started it, starting two at once, keeps one mark for both.
    const second = await startWith(server, 'discord', undefined, { cookie: start.cookie });
    expect(second.cookie).toBe(start.cookie);
    expect((await server.call('GET', path, { headers: { cookie: start.cookie } })).status).toBe(302);
  });

  it("refuses the handoff without the game's own verifier, and burns its code", async () => {
    const { server, providers } = setUp();
    const start = await startWith(server, 'google');
    const callback = await server.call('GET', providers.consent(start.location, { subject: 'g-5' }), { headers: { cookie: start.cookie } });
    const { code } = handedBack(callback.headers.get('location')!);
    const wrong = await server.call('POST', '/v1/auth/handoff', { body: { code, verifier: 'y'.repeat(43) } });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as { error: string }).error).toBe('no_handoff');
    const right = await server.call('POST', '/v1/auth/handoff', { body: { code, verifier: start.verifier } });
    expect(right.status).toBe(401);
    expect(rows(server, 'sessions')).toBe(0);
  });

  it('takes a handoff once, within its 2 minutes', async () => {
    const { server, providers } = setUp();
    const take = async (wait: number) => {
      const start = await startWith(server, 'google');
      const callback = await server.call('GET', providers.consent(start.location, { subject: 'g-6' }), { headers: { cookie: start.cookie } });
      const { code } = handedBack(callback.headers.get('location')!);
      server.advance(wait);
      const body = { code, verifier: start.verifier };
      return [await server.call('POST', '/v1/auth/handoff', { body }), await server.call('POST', '/v1/auth/handoff', { body })];
    };
    const [once, twice] = await take(0);
    expect([once.status, twice.status]).toEqual([200, 401]);
    const [late] = await take(2 * 60_000);
    expect(late.status).toBe(401);
    expect((await server.call('POST', '/v1/auth/handoff', { body: { code: 'short', verifier: 'v' } })).status).toBe(400);
  });

  it("refuses Google's ID token with another nonce, audience or issuer, past its time, or not signed by Google", async () => {
    const { server, providers } = setUp();
    for (const spoil of [{ nonce: 'another' }, { aud: 'someone-else.apps.googleusercontent.com' }, { iss: 'https://evil.example' }, { exp: Math.floor(server.now / 1000) - 3600 }, { forged: true }]) {
      const tried = await signInWith(server, providers, 'google', { subject: 'g-8', email: 'x@example.com', verified: true }, { spoil });
      expect(tried.back, JSON.stringify(spoil)).toEqual({ error: 'failed' });
    }
    expect(rows(server, 'accounts')).toBe(0);
  });
});

describe('linking by a verified email', () => {
  it("signs Google's and Discord's users into the email account of a verified address", async () => {
    const { server, providers } = setUp();
    const email = await signIn(server, 'Linked@Example.com', { name: 'Akara' });
    const google = await signInWith(server, providers, 'google', { subject: 'g-20', email: 'linked@example.com', verified: true });
    expect(google.body!.created).toBe(false);
    expect(google.body!.account).toMatchObject({ id: email.body.account.id, name: 'Akara' });
    const discord = await signInWith(server, providers, 'discord', { subject: '20', email: 'LINKED@example.com', verified: true });
    expect(discord.body!.account.id).toBe(email.body.account.id);
    expect(rows(server, 'accounts')).toBe(1);
    expect(rows(server, 'identities')).toBe(2);
  });

  it("never by an address the provider hasn't verified", async () => {
    const { server, providers } = setUp();
    const email = await signIn(server, 'victim@example.com');
    const google = await signInWith(server, providers, 'google', { subject: 'g-21', email: 'victim@example.com', verified: false });
    const discord = await signInWith(server, providers, 'discord', { subject: '21', email: 'victim@example.com', verified: false });
    expect(google.body!.created).toBe(true);
    expect(discord.body!.created).toBe(true);
    expect(new Set([email.body.account.id, google.body!.account.id, discord.body!.account.id]).size).toBe(3);
    // An account made without a verified address keeps none.
    expect(server.db.prepare('SELECT address FROM accounts WHERE id = ?').get(google.body!.account.id)).toEqual({ address: null });
  });

  it('says how the account signs in, for its ACCOUNT screen: email where it keeps an address, then Google and Discord (HOR-7547)', async () => {
    const { server, providers } = setUp();
    const methods = async (cookie: string) => ((await (await server.call('GET', '/v1/me', { headers: { cookie } })).json()) as { methods: string[] }).methods;
    const email = await signIn(server, 'methods@example.com', { name: 'Akara' });
    expect(await methods(email.cookie)).toEqual(['email']);
    await signInWith(server, providers, 'discord', { subject: '40', email: 'methods@example.com', verified: true });
    const google = await signInWith(server, providers, 'google', { subject: 'g-40', email: 'methods@example.com', verified: true });
    expect(await methods(google.cookie)).toEqual(['email', 'google', 'discord']);
    // An account made by a provider without a verified address has no email way in.
    const alone = await signInWith(server, providers, 'discord', { subject: '41', email: 'unverified@example.com', verified: false });
    expect(await methods(alone.cookie)).toEqual(['discord']);
    // Never the address or the identity's id.
    const body = JSON.stringify(await (await server.call('GET', '/v1/me', { headers: { cookie: google.cookie } })).json());
    for (const secret of ['methods@example.com', 'g-40']) expect(body).not.toContain(secret);
  });

  it("makes a verified address's account the one its email codes reach later", async () => {
    const { server, providers } = setUp();
    const google = await signInWith(server, providers, 'google', { subject: 'g-22', email: 'later@example.com', verified: true });
    const email = await signIn(server, 'later@example.com');
    expect(email.body.created).toBe(false);
    expect(email.body.account.id).toBe(google.body!.account.id);
  });
});

describe('delete my account', () => {
  it('removes its identities and any handoff waiting, so the provider signs in to a new account after', async () => {
    const { server, providers } = setUp();
    const google = await signInWith(server, providers, 'google', { subject: 'g-30', email: 'gone@example.com', verified: true });
    const id = google.body!.account.id;
    await signInWith(server, providers, 'discord', { subject: '30', email: 'gone@example.com', verified: true });
    // A sign-in finished but not yet taken.
    const start = await startWith(server, 'discord');
    await server.call('GET', providers.consent(start.location, { subject: '30' }), { headers: { cookie: start.cookie } });
    expect([rows(server, 'identities'), rows(server, 'oauth_handoffs')]).toEqual([2, 1]);

    const deleted = await server.call('DELETE', '/v1/me', { headers: { cookie: google.cookie, origin: 'https://d2survivors.example' } });
    expect(deleted.status).toBe(200);
    expect([rows(server, 'accounts'), rows(server, 'identities'), rows(server, 'oauth_handoffs'), rows(server, 'sessions')]).toEqual([0, 0, 0, 0]);

    const after = await signInWith(server, providers, 'google', { subject: 'g-30', email: 'gone@example.com', verified: true });
    expect(after.body!.created).toBe(true);
    expect(after.body!.account.id).not.toBe(id);
  });
});

describe('the sweep', () => {
  it('drops sign-ins and handoffs past their time', async () => {
    const { server, providers } = setUp();
    await startWith(server, 'google');
    const start = await startWith(server, 'google');
    await server.call('GET', providers.consent(start.location, { subject: 'g-40' }), { headers: { cookie: start.cookie } });
    expect([rows(server, 'oauth_starts'), rows(server, 'oauth_handoffs')]).toEqual([1, 1]);
    const { sweep } = await import('../src/limits.ts');
    await sweep(server.env.DB, server.now + 10 * 60_000);
    expect([rows(server, 'oauth_starts'), rows(server, 'oauth_handoffs')]).toEqual([0, 0]);
  });
});
