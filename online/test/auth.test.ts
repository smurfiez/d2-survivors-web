// The online server's email-code sign-in, sessions and API rules (HOR-7087), run in Node on fakes.ts.
import { describe, expect, it } from 'vitest';
import { cleanAddress, ipv6Prefix } from '../src/addresses.ts';
import { compareBuilds } from '../src/http.ts';
import { LIMITS } from '../src/limits.ts';
import { signIn, testServer } from './fakes.ts';

const json = async (response: Response) => (await response.json()) as Record<string, any>;

describe('email-code sign-in', () => {
  it('sends a 6-digit code from sign-in@ and signs in with it, making the account once', async () => {
    const server = testServer();
    const asked = await server.call('POST', '/v1/auth/email/code', { body: { address: ' Player@Example.com ', turnstile: 'pass' } });
    expect(asked.status).toBe(202);
    expect(await json(asked)).toEqual({ sent: true, expiresIn: 600, attempt: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    expect(server.sent).toHaveLength(1);
    expect(server.sent[0].to).toBe('player@example.com');
    expect(server.sent[0].from.email).toBe('sign-in@d2survivors.example');
    expect(server.sent[0].text).toContain(server.lastCode());
    expect(server.lastCode()).toMatch(/^\d{6}$/);

    const answer = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'player@example.com', code: server.lastCode(), name: 'Akara' } });
    expect(answer.status).toBe(200);
    const body = await json(answer);
    expect(body.created).toBe(true);
    expect(body.account).toMatchObject({ name: 'Akara', state: 'active' });
    expect(body.account.id).toMatch(/^a[\w-]{22}$/);
    expect(body.session.token).toBeUndefined();
    const cookie = answer.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-d2s-session=s1\.[\w-]+\.[0-9a-f]{32}; /);
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookie).toContain(part);

    const again = await signIn(server, 'PLAYER@example.com');
    expect(again.body.created).toBe(false);
    expect(again.body.account.id).toBe(body.account.id);
    expect(again.body.account.name).toBe('Akara');
  });

  it('stores no address: only its HMAC, and a code only as its HMAC', async () => {
    const server = testServer();
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'player@example.com', turnstile: 'pass' } });
    const code = server.lastCode();
    await signIn(server);
    const dump = JSON.stringify([
      server.db.prepare('SELECT * FROM accounts').all(),
      server.db.prepare('SELECT * FROM sessions').all(),
      server.db.prepare('SELECT * FROM codes').all(),
      server.db.prepare('SELECT * FROM limits').all(),
    ]);
    expect(dump).not.toContain('player');
    expect(dump).not.toContain('example');
    expect(dump).not.toContain('203.0.113');
    expect(dump).not.toContain(code);
    expect(Object.keys(server.db.prepare('SELECT * FROM accounts').get()!).sort()).toEqual(['address', 'admitted', 'auth_v', 'before_ban', 'claimed', 'created', 'folded', 'id', 'name', 'name_reset', 'state']);
  });

  it('gives the desktop app a bearer token when it asks for one', async () => {
    const server = testServer();
    const { body } = await signIn(server, 'desk@example.com', { session: 'bearer' });
    expect(body.session.token).toMatch(/^s1\./);
    const me = await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${body.session.token}` } });
    expect(me.status).toBe(200);
    expect((await json(me)).account.id).toBe(body.account.id);
  });

  it('writes the email in Korean when asked', async () => {
    const server = testServer();
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'ko@example.com', turnstile: 'pass', lang: 'ko' } });
    expect(server.sent[0].subject).toContain('로그인 코드');
  });

  it('refuses a code past its 10 minutes, and a code used once', async () => {
    const server = testServer();
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'late@example.com', turnstile: 'pass' } });
    server.advance(10 * 60_000);
    const late = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'late@example.com', code: server.lastCode() } });
    expect(late.status).toBe(401);
    expect((await json(late)).error).toBe('no_code');

    await server.call('POST', '/v1/auth/email/code', { body: { address: 'late@example.com', turnstile: 'pass' } });
    const code = server.lastCode();
    expect((await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'late@example.com', code } })).status).toBe(200);
    const twice = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'late@example.com', code } });
    expect((await json(twice)).error).toBe('no_code');
  });

  it("a new code leaves the one waiting: each its attempt's, and the game names both (HOR-7484)", async () => {
    const server = testServer();
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'two@example.com', turnstile: 'pass' } });
    const [first, firstAttempt] = [server.lastCode(), server.lastAttempt()];
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'two@example.com', turnstile: 'pass' } });
    const [second, secondAttempt] = [server.lastCode(), server.lastAttempt()];
    expect(secondAttempt).not.toBe(firstAttempt);
    // The first email's code, late, with the second attempt alone: not its code.
    if (first !== second) {
      const old = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: secondAttempt, address: 'two@example.com', code: first } });
      expect((await json(old)).error).toBe('wrong_code');
    }
    // As the game sends it, naming both: it signs in, and the other code goes with it.
    expect((await server.call('POST', '/v1/auth/email/verify', { body: { attempts: [firstAttempt, secondAttempt], address: 'two@example.com', code: first } })).status).toBe(200);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM codes').get()).toEqual({ n: 0 });
  });

  it('needs Turnstile to pass before it sends anything', async () => {
    const server = testServer();
    for (const turnstile of [undefined, 'fail', '', 7]) {
      const answer = await server.call('POST', '/v1/auth/email/code', { body: { address: 'bot@example.com', turnstile } });
      expect(answer.status).toBe(403);
      expect((await json(answer)).error).toBe('turnstile_failed');
    }
    expect(server.sent).toHaveLength(0);
    expect(server.turnstile.mock.calls.at(-1)?.[1].body?.toString()).toContain('remoteip=203.0.113.7');
  });

  it('refuses a bad address, code or name before using the code', async () => {
    const server = testServer();
    for (const address of ['', 'nope', 'a@b', '@example.com', 'a b@example.com', 7, `${'x'.repeat(250)}@example.com`]) {
      const answer = await server.call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'pass' } });
      expect((await json(answer)).error).toBe('bad_address');
    }
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'named@example.com', turnstile: 'pass' } });
    const code = server.lastCode();
    for (const bad of ['12345', 'abcdef', 123456]) {
      expect((await json(await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'named@example.com', code: bad } }))).error).toBe('bad_code');
    }
    const badName = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'named@example.com', code, name: 'x!' } });
    expect((await json(badName)).error).toBe('bad_name');
    const spaced = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'named@example.com', code: `${code.slice(0, 3)} ${code.slice(3)}` } });
    expect(spaced.status).toBe(200);
  });

  it('turns an Email Service refusal into a wait, and drops the code it never sent', async () => {
    const server = testServer();
    server.mail.fail = 'E_DAILY_LIMIT_EXCEEDED';
    const busy = await server.call('POST', '/v1/auth/email/code', { body: { address: 'quota@example.com', turnstile: 'pass' } });
    expect(busy.status).toBe(503);
    expect(busy.headers.get('retry-after')).toBe('600');
    expect(await json(busy)).toMatchObject({ error: 'email_busy', retryAfter: 600 });
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM codes').get()).toEqual({ n: 0 });
    server.mail.fail = 'E_DELIVERY_FAILED';
    expect((await server.call('POST', '/v1/auth/email/code', { body: { address: 'quota@example.com', turnstile: 'pass' } })).status).toBe(502);
  });
});

describe('the staging smoke key', () => {
  it('answers the smoke address its code without sending, and skips Turnstile', async () => {
    const server = testServer();
    const answer = await server.call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example' }, headers: { 'x-d2s-smoke': 'test-smoke-key' } });
    expect(answer.status).toBe(202);
    const body = await json(answer);
    expect(body.sent).toBe(false);
    expect(body.code).toMatch(/^\d{6}$/);
    expect(server.sent).toHaveLength(0);
    expect(server.turnstile).not.toHaveBeenCalled();
  });

  it('still sends any other address for real', async () => {
    const server = testServer();
    const answer = await server.call('POST', '/v1/auth/email/code', { body: { address: 'hello@d2survivors.example' }, headers: { 'x-d2s-smoke': 'test-smoke-key' } });
    expect(await json(answer)).toEqual({ sent: true, expiresIn: 600, attempt: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
    expect(server.sent).toHaveLength(1);
  });

  it("never refuses the smoke's own addresses a code for the address's limits: the update run again within the hour (13 Nov's 429)", async () => {
    const server = testServer();
    for (const address of ['smoke@d2survivors.example', 'smoke+load999999@d2survivors.example']) {
      for (let i = 0; i < 3 * LIMITS.codesPerAddressDay; i++) {
        const answer = await server.call('POST', '/v1/auth/email/code', { body: { address }, headers: { 'x-d2s-smoke': 'test-smoke-key' } });
        expect(answer.status, `${address}, code ${i + 1}`).toBe(202);
        expect((await json(answer)).code).toMatch(/^\d{6}$/);
      }
    }
    expect(server.sent).toHaveLength(0);
  });

  it("keeps every address limit for what is emailed: another address with the key, the smoke's own without it", async () => {
    for (const [address, headers] of [
      ['hello@d2survivors.example', { 'x-d2s-smoke': 'test-smoke-key' }],
      ['smoke@d2survivors.example', {}],
      ['smoke@d2survivors.example', { 'x-d2s-smoke': 'wrong' }],
    ] as const) {
      const fresh = testServer();
      const call = (i: number) => fresh.call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'pass' }, headers, ip: `198.51.100.${i}` });
      for (let i = 0; i < LIMITS.codesPerAddressHour; i++) expect((await call(i)).status, address).toBe(202);
      const refused = await call(99);
      expect(refused.status, `${address} ${JSON.stringify(headers)}`).toBe(429);
      expect((await json(refused)).error).toBe('rate_limited');
    }
    // And on live the smoke key is nothing: smoke@ is a player's address there.
    const live = testServer({ ENVIRONMENT: 'live' });
    for (let i = 0; i < LIMITS.codesPerAddressHour; i++) {
      expect((await live.call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example', turnstile: 'pass' }, headers: { 'x-d2s-smoke': 'test-smoke-key' }, ip: `198.51.100.${i}` })).status).toBe(202);
    }
    expect((await live.call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example', turnstile: 'pass' }, headers: { 'x-d2s-smoke': 'test-smoke-key' }, ip: '198.51.100.99' })).status).toBe(429);
  });

  it('means nothing with a wrong key, or anywhere but staging', async () => {
    for (const [overrides, key] of [
      [{}, 'wrong'],
      [{ ENVIRONMENT: 'live' }, 'test-smoke-key'],
      [{ SMOKE_KEY: undefined }, 'undefined'],
    ] as const) {
      const server = testServer(overrides);
      const answer = await server.call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example' }, headers: { 'x-d2s-smoke': key } });
      expect((await json(answer)).error).toBe('turnstile_failed');
    }
  });
});

describe('sessions', () => {
  it('reads me by the cookie, and signs out', async () => {
    const server = testServer();
    const { cookie, body } = await signIn(server);
    const me = await server.call('GET', '/v1/me', { headers: { cookie } });
    expect(me.status).toBe(200);
    const shown = await json(me);
    expect(shown.account).toEqual(body.account);
    expect(Object.keys(shown.modes)).toEqual(['softcore', 'hardcore']);
    expect(shown.modes.hardcore).toMatchObject({ mode: 'hardcore', account: { id: body.account.id }, save: { version: 0, empty: true } });

    const out = await server.call('POST', '/v1/auth/sign-out', { headers: { cookie, origin: 'https://d2survivors.example' } });
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await server.call('GET', '/v1/me', { headers: { cookie } })).status).toBe(401);
  });

  it("refuses a cookie's sign-out or delete from another site", async () => {
    const server = testServer();
    const { cookie } = await signIn(server);
    for (const [method, path] of [['POST', '/v1/auth/sign-out'], ['DELETE', '/v1/me']]) {
      for (const origin of [undefined, 'https://evil.example']) {
        const answer = await server.call(method, path, { headers: { cookie, ...(origin ? { origin } : {}) } });
        expect(answer.status).toBe(403);
        expect((await json(answer)).error).toBe('forbidden_origin');
      }
    }
    expect((await server.call('GET', '/v1/me', { headers: { cookie } })).status).toBe(200);
  });

  it('refuses a forged, garbled or expired token', async () => {
    const server = testServer();
    const { body } = await signIn(server, 'player@example.com', { session: 'bearer' });
    const token = body.session.token!;
    const forged = `${token.slice(0, token.lastIndexOf('.'))}.${'0'.repeat(32)}`;
    for (const bad of [forged, 'garbage', `${token}x`, 's1..']) {
      const answer = await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${bad}` } });
      expect(answer.status).toBe(401);
      expect(await json(answer)).toEqual({ error: 'unauthorized', message: 'Sign in first.' });
    }
    server.advance(30 * 24 * 3600_000);
    expect((await server.call('GET', '/v1/me', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
  });

  it('renews a session as it is used, once a day at most, so one played on never runs out (HOR-7484)', async () => {
    const server = testServer();
    const DAY = 24 * 3600_000;
    const { body } = await signIn(server, 'player@example.com', { session: 'bearer' });
    const bearer = { authorization: `Bearer ${body.session.token!}` };
    const expiry = () => (server.db.prepare('SELECT expires FROM sessions').get() as { expires: number }).expires;
    const signedAt = server.now;
    // Within its first day, a call leaves it as it is: no write per call.
    server.advance(3600_000);
    expect((await server.call('GET', '/v1/me', { headers: bearer })).status).toBe(200);
    expect(expiry()).toBe(signedAt + 30 * DAY);
    // Used every 20 days, it outlives its first 30 by far.
    for (let i = 0; i < 4; i++) {
      server.advance(20 * DAY);
      expect((await server.call('GET', '/v1/me', { headers: bearer })).status).toBe(200);
      expect(expiry()).toBe(server.now + 30 * DAY);
    }
    // Left alone 30 days, it ends.
    server.advance(30 * DAY);
    expect((await server.call('GET', '/v1/me', { headers: bearer })).status).toBe(401);
  });

  it("answers the call though its session's renewal can't be written (D1 refusing writes): renewed by a later call (HOR-7725)", async () => {
    const server = testServer();
    const DAY = 24 * 3600_000;
    const { body } = await signIn(server, 'player@example.com', { session: 'bearer' });
    const bearer = { authorization: `Bearer ${body.session.token!}` };
    const expiry = () => (server.db.prepare('SELECT expires FROM sessions').get() as { expires: number }).expires;
    const signedAt = server.now;
    server.advance(2 * DAY);
    const db = server.env.DB as unknown as { prepare: (sql: string) => unknown };
    const prepare = db.prepare;
    db.prepare = (sql: string) => {
      if (/^UPDATE sessions/.test(sql)) throw new Error('D1_ERROR: Network connection lost.');
      return prepare(sql);
    };
    expect((await server.call('GET', '/v1/me', { headers: bearer })).status).toBe(200);
    expect((await server.call('GET', '/v1/save/softcore', { headers: { ...bearer, 'x-d2s-build': 'dev' } })).status).toBe(200);
    expect(expiry()).toBe(signedAt + 30 * DAY);
    db.prepare = prepare;
    expect((await server.call('GET', '/v1/me', { headers: bearer })).status).toBe(200);
    expect(expiry()).toBe(server.now + 30 * DAY);
  });

  it("renews a cookie session's cookie with the answer (HOR-7484)", async () => {
    const server = testServer();
    const { cookie } = await signIn(server);
    server.advance(2 * 24 * 3600_000);
    const me = await server.call('GET', '/v1/me', { headers: { cookie } });
    expect(me.status).toBe(200);
    const renewed = me.headers.get('set-cookie') ?? '';
    expect(renewed).toContain(`${cookie}; `);
    expect(renewed).toContain(`Max-Age=${30 * 24 * 3600}`);
    // A sign-out's own cookie wins over the renewal.
    server.advance(2 * 24 * 3600_000);
    const out = await server.call('POST', '/v1/auth/sign-out', { headers: { cookie, origin: 'https://d2survivors.example' } });
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('refuses a banned account', async () => {
    const server = testServer();
    const { cookie, body } = await signIn(server);
    server.db.prepare("UPDATE accounts SET state = 'banned' WHERE id = ?").run(body.account.id);
    expect((await json(await server.call('GET', '/v1/me', { headers: { cookie } }))).error).toBe('banned');
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'player@example.com', turnstile: 'pass' } });
    const again = await server.call('POST', '/v1/auth/email/verify', { body: { attempt: server.lastAttempt(), address: 'player@example.com', code: server.lastCode() } });
    expect(again.status).toBe(403);
  });
});

describe('the API', () => {
  it('answers every error in one shape', async () => {
    const server = testServer();
    const answers = [
      await server.call('GET', '/nope'),
      await server.call('GET', '/v1/nope'),
      await server.call('GET', '/v1/auth/email/code'),
      await server.call('GET', '/v1/me'),
      await server.call('POST', '/v1/auth/email/code', { body: 'not json' }),
      await server.call('POST', '/v1/auth/email/code', { body: '[1]' }),
    ];
    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 405, 401, 400, 400]);
    for (const answer of answers) {
      expect(answer.headers.get('content-type')).toContain('application/json');
      const body = await json(answer);
      expect(typeof body.error).toBe('string');
      expect(typeof body.message).toBe('string');
    }
  });

  it("needs the game's build on every call, and refuses an older one", async () => {
    const server = testServer({ MIN_BUILD: '20261107.2', ALLOW_DEV_BUILD: '0' });
    const ask = (build?: string) => server.call('GET', '/v1/me', { headers: build === undefined ? { 'x-d2s-build': '' } : { 'x-d2s-build': build } });
    expect((await json(await ask())).error).toBe('build_missing');
    expect((await json(await ask('1.0'))).error).toBe('build_invalid');
    const old = await ask('20261107.1');
    expect(old.status).toBe(426);
    expect(await json(old)).toMatchObject({ error: 'build_old', minBuild: '20261107.2' });
    expect((await ask('dev')).status).toBe(426);
    expect((await ask('20261107.2')).status).toBe(401);
    expect((await ask('20261108.1')).status).toBe(401);
    expect((await server.call('GET', '/health', { headers: { 'x-d2s-build': '' } })).status).toBe(200);
    expect(compareBuilds('20261107.10', '20261107.9')).toBe(1);
  });

  it('caps a body at 4 KB, and wants JSON', async () => {
    const server = testServer();
    const big = await server.call('POST', '/v1/auth/email/code', { body: { address: 'a@example.com', turnstile: 'x'.repeat(5000) } });
    expect(big.status).toBe(413);
    expect((await json(big)).error).toBe('too_large');
    const form = await server.call('POST', '/v1/auth/email/code', { body: 'address=a', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(form.status).toBe(415);
  });

  it("lets the website's origins call with credentials, and no other", async () => {
    const server = testServer();
    const ok = await server.call('OPTIONS', '/v1/me', { headers: { origin: 'https://d2survivors.example' } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://d2survivors.example');
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    expect(ok.headers.get('access-control-allow-headers')).toContain('x-d2s-build');
    expect((await server.call('OPTIONS', '/v1/me', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    const call = await server.call('GET', '/v1/me', { headers: { origin: 'http://localhost:5173' } });
    expect(call.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect((await server.call('GET', '/v1/me', { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('addresses', () => {
  it('folds an email address, and refuses what is not one', () => {
    expect(cleanAddress('  Ana.Maria+d2@Mail.Example.KR ')).toBe('ana.maria+d2@mail.example.kr');
    expect(cleanAddress('a@b.c')).toBeNull();
    expect(cleanAddress('a@@b.com')).toBeNull();
  });

  it('refuses a control character, a zero-width one or a bidirectional mark anywhere in it (HOR-9113)', () => {
    for (const bad of ['a\u001b[31m@x.com', 'a\u0007@x.com', 'a\u0000@x.com', 'a\u007f@x.com', 'a\u0085@x.com', 'a\u202e@x.com', 'a\u200b@x.com', 'a@x\u2066.com', 'a@x.c\u001bm', 'a\nb@x.com']) {
      expect(cleanAddress(bad), JSON.stringify(bad)).toBeNull();
    }
    // An address of letters beyond ASCII still passes.
    expect(cleanAddress('jo@例え.jp')).toBe('jo@例え.jp');
    expect(cleanAddress('민수@메일.한국')).toBe('민수@메일.한국');
  });

  it("counts an IPv6 address by its /64", () => {
    expect(ipv6Prefix('2001:db8::1')).toBe('2001:0db8:0000:0000');
    expect(ipv6Prefix('2001:db8:1:2:3:4:5:6')).toBe('2001:0db8:0001:0002');
    expect(ipv6Prefix('::1')).toBe('0000:0000:0000:0000');
    expect(ipv6Prefix('1::2::3')).toBeNull();
    expect(ipv6Prefix('2001:db8:1:2:3:4:5:6:7')).toBeNull();
  });
});
