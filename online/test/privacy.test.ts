// The owner's privacy and legal answers (HOR-7092, 9 Nov) that the server carries out: the moderation log kept two
// years, its older lines deleted by the hourly cron, and a moderator's reset of an insulting, hateful or impersonating
// name to a generic one, unique as every name is, logged with the old name, and shown to its player until she picks one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockedName, cleanName } from '../../src/leaderboard/name.ts';
import { hourly } from '../src/index.ts';
import { DAY, HOUR } from '../src/limits.ts';
import { MODERATION_KEPT_MS } from '../src/moderation.ts';
import { GENERIC_PREFIX, genericName } from '../src/names.ts';
import { signIn, testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
type Server = ReturnType<typeof testServer>;

afterEach(() => vi.restoreAllMocks());

/** A call's status and JSON body. */
async function json(response: Response | Promise<Response>) {
  const answer = await response;
  return { status: answer.status, body: (await answer.json()) as Record<string, any> };
}

/** The owner's admin call, a POST. */
const mod = (server: Server, path: string, body: Record<string, unknown>) =>
  json(server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', ...body } }));

/** A player signed in and named. */
async function named(server: Server, address: string, name: string) {
  const { body } = await signIn(server, address, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}` };
  expect((await json(server.call('POST', '/v1/me/name', { headers: auth, body: { name } }))).status).toBe(200);
  return { id: body.account.id, auth };
}

describe('the moderation log, two years', () => {
  it('the hourly cron deletes the lines older than two years, and keeps the rest', async () => {
    expect(MODERATION_KEPT_MS).toBe(730 * DAY);
    const server = testServer({ ADMIN_KEY: ADMIN });
    const { id } = await named(server, 'old@example.com', 'Bishibosh');
    expect((await mod(server, '/account/hide', { account: id, reason: 'first' })).status).toBe(200);
    server.advance(MODERATION_KEPT_MS - HOUR);
    expect((await mod(server, '/account/unhide', { account: id, reason: 'second' })).status).toBe(200);
    const reasons = () => (server.db.prepare('SELECT reason FROM moderation ORDER BY id').all() as { reason: string }[]).map((r) => r.reason);

    await hourly(server.env, server.now);
    expect(reasons()).toEqual(['first', 'second']);
    // Two hours on, the first line is past two years; the second isn't.
    server.advance(2 * HOUR);
    await hourly(server.env, server.now);
    expect(reasons()).toEqual(['second']);
    server.advance(MODERATION_KEPT_MS);
    await hourly(server.env, server.now);
    expect(reasons()).toEqual([]);
  });
});

describe("a moderator's name reset", () => {
  it('a generic name, D2’s rule’s and unique; the old one freed and in the log; the player told until she picks one', async () => {
    const server = testServer({ ADMIN_KEY: ADMIN });
    const bad = await named(server, 'bad@example.com', 'Diablo_Admin');
    const other = await named(server, 'other@example.com', 'Wanderer_Babab');
    // The first generic name tried is the other player's: the reset tries another.
    let draws = 0;
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(((array: Uint32Array) => {
      array[0] = draws++ < 5 ? 0 : 2 ** 31;
      return array;
    }) as unknown as typeof crypto.getRandomValues);
    const reset = await mod(server, '/account/reset-name', { account: bad.id, reason: 'pretends to be staff' });
    vi.restoreAllMocks();
    expect(reset).toEqual({ status: 200, body: { account: bad.id, was: 'Diablo_Admin', name: 'Wanderer_Mimim' } });

    // The player sees it, and the mark that says why; the boards and everyone else, the name alone.
    const me = await json(server.call('GET', '/v1/me', { headers: bad.auth }));
    expect(me.body.account).toMatchObject({ name: 'Wanderer_Mimim', nameReset: true });
    expect((await json(server.call('GET', '/v1/me', { headers: other.auth }))).body.account.nameReset).toBe(false);
    // Logged with its reason, the old name and the new.
    expect(server.db.prepare("SELECT actor, action, account, reason FROM moderation WHERE action = 'reset-name'").all()).toEqual([
      { actor: 'test', action: 'reset-name', account: bad.id, reason: '"Diablo_Admin" to "Wanderer_Mimim": pretends to be staff' },
    ]);
    // Unique: its key is the account's, the old one free.
    expect(server.db.prepare('SELECT key FROM names WHERE account = ?1').all(bad.id)).toEqual([{ key: 'wanderer_mimim' }]);
    expect((await json(server.call('POST', '/v1/me/name', { headers: other.auth, body: { name: 'diablo_admin' } }))).status).toBe(200);
    expect((await json(server.call('POST', '/v1/me/name', { headers: other.auth, body: { name: 'WANDERER_MIMIM' } }))).status).toBe(409);

    // A name she picks, or the generic one kept, ends the mark.
    const kept = await json(server.call('POST', '/v1/me/name', { headers: bad.auth, body: { name: 'Wanderer_Mimim' } }));
    expect(kept.body.account).toMatchObject({ name: 'Wanderer_Mimim', nameReset: false });
    expect((await json(server.call('GET', '/v1/me', { headers: bad.auth }))).body.account.nameReset).toBe(false);
  });

  it('takes a reason, an account and a name to reset; the tool’s key alone reaches it', async () => {
    const server = testServer({ ADMIN_KEY: ADMIN });
    const { id } = await named(server, 'p@example.com', 'Rakanishu');
    expect((await mod(server, '/account/reset-name', { account: id, reason: '' })).status).toBe(400);
    expect((await mod(server, '/account/reset-name', { account: 'aNoSuchAccount1234', reason: 'x' })).status).toBe(404);
    const nameless = (await signIn(server, 'nameless@example.com')).body.account.id;
    expect(await mod(server, '/account/reset-name', { account: nameless, reason: 'x' })).toMatchObject({ status: 409, body: { error: 'no_name' } });
    expect((await server.call('POST', '/v1/admin/account/reset-name', { body: { account: id, reason: 'x' } })).status).toBe(404);
    expect(server.db.prepare('SELECT name, name_reset FROM accounts WHERE id = ?1').get(id)).toEqual({ name: 'Rakanishu', name_reset: null });
  });

  it('every generic name has D2’s rule’s shape; the few the slurs’ list refuses ("Wanderer_Pedos") the reset passes over', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let refused = 0;
    for (let i = 0; i < 2000; i++) {
      const name = genericName(random);
      expect(name.startsWith(GENERIC_PREFIX)).toBe(true);
      expect(name).toMatch(/^Wanderer_[A-Z][a-z]{4}$/);
      if (cleanName(name) === name) continue;
      expect(blockedName(name)).toBe(true);
      refused++;
    }
    expect(refused).toBeLessThan(40);
    expect(genericName(() => 0)).toBe('Wanderer_Babab');
    expect(genericName(() => 0.999)).toBe('Wanderer_Zuzuz');
  });
});
