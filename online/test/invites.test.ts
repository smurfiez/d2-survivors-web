// The beta's invite codes (HOR-7814, src/invites.ts): with INVITES = "on", a new account plays online only once it has
// redeemed a single-use code the owner made; accounts from before are admitted; a code revoked takes its account's
// admission back; staging's smoke accounts are admitted as they're made; with the gate off (live) nothing changes. Run in
// Node on fakes.ts.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';
import { cleanInviteCode, INVITE_ALPHABET, newInviteCode, shownCode } from '../src/invites.ts';
import type { Env } from '../src/env.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

function setUp(overrides: Partial<Env> = {}) {
  return testServer({ ADMIN_KEY, INVITES: 'on', ...overrides });
}
type Server = ReturnType<typeof setUp>;

async function newCodes(server: Server, count = 1): Promise<{ n: number; code: string }[]> {
  const made = await server.call('POST', '/v1/admin/invites/new', { headers: admin, body: { count, reason: 'testers' } });
  expect(made.status).toBe(200);
  return ((await made.json()) as { made: { n: number; code: string }[] }).made;
}

async function player(server: Server, address: string) {
  const signed = await signIn(server, address, { session: 'bearer' });
  expect(signed.status).toBe(200);
  return { id: signed.body.account.id, token: signed.body.session.token!, account: signed.body.account as Record<string, unknown>, created: signed.body.created };
}

const redeem = (server: Server, token: string, code: unknown, ip?: string) => server.call('POST', '/v1/me/invite', { headers: bearer(token), body: { code }, ...(ip && { ip }) });
const place = (server: Server, token: string) => server.call('POST', '/v1/place', { headers: bearer(token) });
const me = (server: Server, token: string) => server.call('GET', '/v1/me', { headers: bearer(token) });

describe('invite codes', () => {
  it('are three groups of four, with no lookalikes, typed in any case or spacing', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{12}$/);
    for (const c of '01OIL') expect(INVITE_ALPHABET).not.toContain(c);
    expect(shownCode(code)).toMatch(/^.{4}-.{4}-.{4}$/);
    expect(cleanInviteCode(` ${shownCode(code).toLowerCase()} `)).toBe(code);
    expect(cleanInviteCode('ABCD EFGH JKMN')).toBe('ABCDEFGHJKMN');
    expect(cleanInviteCode('ABCD-EFGH-JKM0')).toBeNull();
    expect(cleanInviteCode('ABCD-EFGH')).toBeNull();
    expect(cleanInviteCode(12)).toBeNull();
  });

  it("let a new account sign in, then refuse its online calls till it redeems a code, once and for good", async () => {
    const server = setUp();
    const [{ code }] = await newCodes(server);
    const p = await player(server, 'tester@example.com');
    // Sign-in completes, and says a code is wanted.
    expect(p.created).toBe(true);
    expect(p.account.inviteNeeded).toBe(true);
    // The door, the account, a name, a save, a run: 403 invite_needed, in plain words.
    const refusal = { error: 'invite_needed', message: 'Online beta is invite-only. Enter your beta code.' };
    for (const answer of [
      await place(server, p.token),
      await me(server, p.token),
      await server.call('POST', '/v1/me/name', { headers: bearer(p.token), body: { name: 'Tester' } }),
      await server.call('GET', '/v1/save/softcore', { headers: bearer(p.token) }),
      await server.call('GET', '/v1/run/softcore', { headers: bearer(p.token) }),
      await server.call('POST', '/v1/claim', { headers: bearer(p.token), body: { saves: [] } }),
    ]) {
      expect(answer.status).toBe(403);
      expect(await answer.json()).toEqual(refusal);
    }
    // Wrong, then right: admitted, and the door opens.
    const wrong = await redeem(server, p.token, 'ABCD-EFGH-JKMN');
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: 'invite_wrong', message: "That code isn't right. Check it and try again." });
    const right = await redeem(server, p.token, code.toLowerCase());
    expect(right.status).toBe(200);
    const body = (await right.json()) as { account: Record<string, unknown> };
    expect(body.account.id).toBe(p.id);
    expect(body.account.inviteNeeded).toBeUndefined();
    expect((await place(server, p.token)).status).toBe(200);
    expect((await me(server, p.token)).status).toBe(200);
    // For good: a new sign-in needs nothing, and a second redeem spends nothing.
    const again = await player(server, 'tester@example.com');
    expect(again.account.inviteNeeded).toBeUndefined();
    expect((await redeem(server, again.token, 'whatever')).status).toBe(200);
    // Logged with its number, never the code.
    const log = server.db.prepare("SELECT actor, action, account, reason FROM moderation WHERE action = 'invite-used'").all();
    expect(log).toEqual([{ actor: 'player', action: 'invite-used', account: p.id, reason: 'invite #1' }]);
    expect(JSON.stringify(server.db.prepare('SELECT * FROM moderation').all())).not.toContain(code.replace(/-/g, '').slice(0, 4) + code.slice(5, 9));
  });

  it('are single use: a second account is told the code was used', async () => {
    const server = setUp();
    const [{ code }] = await newCodes(server);
    const a = await player(server, 'a@example.com');
    const b = await player(server, 'b@example.com');
    const [first, second] = await Promise.all([redeem(server, a.token, code), redeem(server, b.token, code)]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const loser = first.status === 409 ? first : second;
    expect(await loser.json()).toEqual({ error: 'invite_used', message: 'That code was already used. Ask for a new one.' });
    const admitted = server.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE admitted IS NOT NULL').get();
    expect(admitted).toEqual({ n: 1 });
  });

  it('are limited by the account, right or wrong', async () => {
    const server = setUp();
    const p = await player(server, 'guesser@example.com');
    for (let i = 0; i < 10; i++) expect((await redeem(server, p.token, 'ABCD-EFGH-JKMN')).status).toBe(400);
    const limited = await redeem(server, p.token, 'ABCD-EFGH-JKMN');
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { error: string }).error).toBe('rate_limited');
  });

  it('are made, listed with who used them, and revoked, which takes the account out again', async () => {
    const server = setUp();
    const made = await newCodes(server, 3);
    expect(made.map((m) => m.n)).toEqual([1, 2, 3]);
    const p = await player(server, 'tester@example.com');
    await server.call('POST', '/v1/admin/invites/new', { headers: admin, body: { count: 0, reason: 'r' } }).then((a) => expect(a.status).toBe(400));
    expect((await redeem(server, p.token, made[1].code)).status).toBe(200);
    // A name, so the list shows it.
    expect((await server.call('POST', '/v1/me/name', { headers: bearer(p.token), body: { name: 'Tester' } })).status).toBe(200);

    const listed = (await (await server.call('GET', '/v1/admin/invites', { headers: admin })).json()) as { on: boolean; unused: number; used: number; revoked: number; invites: { n: number; code: string; state: string; usedBy: unknown }[] };
    expect(listed).toMatchObject({ on: true, unused: 2, used: 1, revoked: 0 });
    expect(listed.invites.map((i) => [i.n, i.state])).toEqual([[3, 'unused'], [2, 'used'], [1, 'unused']]);
    expect(listed.invites[1]).toMatchObject({ code: made[1].code, usedBy: { account: p.id, name: 'Tester' } });

    // Revoked by the code: the account is out at once, its session refused online.
    const revoked = await server.call('POST', '/v1/admin/invites/revoke', { headers: admin, body: { invite: made[1].code, reason: 'left the beta' } });
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toMatchObject({ n: 2, was: 'used', usedBy: { account: p.id, name: 'Tester' } });
    expect(((await (await place(server, p.token)).json()) as { error: string }).error).toBe('invite_needed');
    // The code admits no one again; an unused one revoked by its number neither.
    const again = await redeem(server, p.token, made[1].code);
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: string }).error).toBe('invite_revoked');
    expect((await server.call('POST', '/v1/admin/invites/revoke', { headers: admin, body: { invite: '#3', reason: 'spare' } })).status).toBe(200);
    expect(((await (await redeem(server, p.token, made[2].code)).json()) as { error: string }).error).toBe('invite_revoked');
    // Another code lets the account back in.
    expect((await redeem(server, p.token, made[0].code)).status).toBe(200);
    expect((await place(server, p.token)).status).toBe(200);
    // The log names numbers alone, never a code.
    const log = server.db.prepare("SELECT action, account, reason FROM moderation WHERE action LIKE 'invite%' ORDER BY id").all() as { action: string; reason: string }[];
    expect(log.map((l) => l.action)).toEqual(['invites-new', 'invite-used', 'invite-revoke', 'invite-revoke', 'invite-used']);
    expect(log[0].reason).toBe('3 invites, #1 to #3: testers');
    expect(log[2]).toEqual({ action: 'invite-revoke', account: p.id, reason: 'invite #2, its account no longer admitted: left the beta' });
    const all = JSON.stringify(server.db.prepare('SELECT * FROM moderation').all());
    for (const m of made) expect(all).not.toContain(m.code.replace(/-/g, '').slice(0, 8));
  });

  it("are the admin key's alone", async () => {
    const server = setUp();
    expect((await server.call('GET', '/v1/admin/invites')).status).toBe(404);
    expect((await server.call('POST', '/v1/admin/invites/new', { body: { reason: 'r' } })).status).toBe(404);
  });

  it("admit staging's smoke accounts as they're made, so the smoke and the beta update's gates play on", async () => {
    const server = setUp();
    // online/smoke.ts checks the code with the key as X-D2S-Past-Shut alone; onlinePlay.ts smokeSession as X-D2S-Smoke.
    for (const [address, header] of [['smoke@d2survivors.example', 'x-d2s-past-shut'], ['smoke+load999999@d2survivors.example', 'x-d2s-smoke']]) {
      const smoke = { 'x-d2s-smoke': 'test-smoke-key' };
      const asked = await server.call('POST', '/v1/auth/email/code', { headers: smoke, body: { address, turnstile: 'smoke' } });
      const { code, attempt } = (await asked.json()) as { code: string; attempt: string };
      const signed = await server.call('POST', '/v1/auth/email/verify', { headers: { [header]: 'test-smoke-key' }, body: { address, code, attempt, name: address.includes('load') ? 'Clear' : 'Smoke', session: 'bearer' } });
      const body = (await signed.json()) as { account: Record<string, unknown>; session: { token: string } };
      expect(body.account.inviteNeeded).toBeUndefined();
      // The smoke's later calls carry the key as X-D2S-Past-Shut, or nothing: admitted either way.
      expect((await place(server, body.session.token)).status).toBe(200);
    }
    // The smoke address signed in WITHOUT the smoke key (a code emailed to its mailbox) is any new account; and a wrong
    // key admits no one.
    const plain = await player(server, 'smoke+load5@d2survivors.example');
    expect(plain.account.inviteNeeded).toBe(true);
    await server.call('POST', '/v1/auth/email/code', { body: { address: 'smoke+load6@d2survivors.example', turnstile: 'pass' } });
    const wrongKey = await server.call('POST', '/v1/auth/email/verify', { headers: { 'x-d2s-past-shut': 'not-the-key' }, body: { address: 'smoke+load6@d2survivors.example', code: server.lastCode(), attempt: server.lastAttempt() } });
    expect(((await wrongKey.json()) as { account: Record<string, unknown> }).account.inviteNeeded).toBe(true);
    // A smoke account made before the key admitted it is admitted at its next keyed sign-in.
    const asked = await server.call('POST', '/v1/auth/email/code', { headers: { 'x-d2s-smoke': 'test-smoke-key' }, body: { address: 'smoke+load5@d2survivors.example', turnstile: 'smoke' } });
    const { code, attempt } = (await asked.json()) as { code: string; attempt: string };
    const keyed = await server.call('POST', '/v1/auth/email/verify', { headers: { 'x-d2s-smoke': 'test-smoke-key' }, body: { address: 'smoke+load5@d2survivors.example', code, attempt } });
    expect(((await keyed.json()) as { account: Record<string, unknown> }).account.inviteNeeded).toBeUndefined();
  });

  it('change nothing with the gate off: new accounts play, and are admitted for the day it turns on', async () => {
    for (const INVITES of [undefined, '', 'off']) {
      const server = testServer({ ADMIN_KEY, ...(INVITES !== undefined && { INVITES }) });
      const p = await player(server, 'anyone@example.com');
      expect(p.account.inviteNeeded).toBeUndefined();
      expect((await place(server, p.token)).status).toBe(200);
      expect((await me(server, p.token)).status).toBe(200);
      expect(server.db.prepare('SELECT admitted FROM accounts WHERE id = ?').get(p.id)).toEqual({ admitted: server.now });
      // A code made there is listed as off, and redeeming spends nothing.
      const made = (await (await server.call('POST', '/v1/admin/invites/new', { headers: admin, body: { reason: 'r' } })).json()) as { on: boolean; made: { code: string }[] };
      expect(made.on).toBe(false);
      expect((await redeem(server, p.token, made.made[0].code)).status).toBe(200);
      expect(server.db.prepare('SELECT used_by FROM invites').get()).toEqual({ used_by: null });
    }
  });

  it('stay off on live and wrangler dev even with the var set: never the live release', async () => {
    for (const ENVIRONMENT of ['live', 'dev']) {
      const server = testServer({ ADMIN_KEY, ENVIRONMENT, INVITES: 'on', SMOKE_KEY: undefined });
      const p = await player(server, 'anyone@example.com');
      expect(p.account.inviteNeeded, ENVIRONMENT).toBeUndefined();
      expect((await place(server, p.token)).status, ENVIRONMENT).toBe(200);
      expect((await me(server, p.token)).status, ENVIRONMENT).toBe(200);
      // Admitted as made, and a code a moderator made there is listed as off.
      expect(server.db.prepare('SELECT admitted FROM accounts WHERE id = ?').get(p.id)).toEqual({ admitted: server.now });
      const listed = (await (await server.call('GET', '/v1/admin/invites', { headers: admin })).json()) as { on: boolean };
      expect(listed.on, ENVIRONMENT).toBe(false);
    }
  });

  it('are made 100 in one call, one D1 batch, each its own', async () => {
    const server = setUp();
    const batch = vi.spyOn(server.env.DB, 'batch');
    const made = await newCodes(server, 100);
    expect(made).toHaveLength(100);
    expect(new Set(made.map((m) => m.code)).size).toBe(100);
    expect(made.map((m) => m.n)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(batch).toHaveBeenCalledTimes(1);
    expect((await server.call('POST', '/v1/admin/invites/new', { headers: admin, body: { count: 101, reason: 'r' } })).status).toBe(400);
  });

  it("are on in staging's wrangler.toml alone: live and wrangler dev leave the gate off", () => {
    const toml = readFileSync(join(import.meta.dirname, '../wrangler.toml'), 'utf8');
    const section = (name: string) => toml.split(/^\[/m).find((part) => part.startsWith(`${name}]`)) ?? '';
    expect(section('env.staging.vars')).toMatch(/^INVITES = "on"$/m);
    expect(section('env.live.vars')).not.toMatch(/INVITES/);
    expect(section('vars')).not.toMatch(/INVITES/);
  });

  it('the migration admits every account that exists, from its creation', () => {
    const db = new DatabaseSync(':memory:');
    const dir = join(import.meta.dirname, '../migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files.filter((f) => f < '0015')) db.exec(readFileSync(join(dir, file), 'utf8'));
    db.exec("INSERT INTO accounts (id, address, name, created) VALUES ('a1', 'x1', 'Dana', 11), ('a2', NULL, NULL, 22)");
    for (const file of files.filter((f) => f >= '0015')) db.exec(readFileSync(join(dir, file), 'utf8'));
    expect(db.prepare('SELECT id, admitted FROM accounts ORDER BY id').all()).toEqual([
      { id: 'a1', admitted: 11 },
      { id: 'a2', admitted: 22 },
    ]);
  });

  it('let an account waiting for a code sign out and delete itself', async () => {
    const server = setUp();
    const p = await player(server, 'leaver@example.com');
    expect((await server.call('DELETE', '/v1/me', { headers: bearer(p.token) })).status).toBe(200);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toEqual({ n: 0 });
  });
});
