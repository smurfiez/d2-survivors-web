// The beta's COPY MY LIVE SAVE (HOR-8709): the beta server takes a player's live save as their beta save, on a beta
// account that holds nothing at once, over one that holds progress only when asked to (the game warns first). It answers
// on the beta server alone (staging or dev, BETA_COPY on): live, the candidate, or a server with it off answer as if
// there were no such call, before the body is read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';

const HERO = JSON.parse(readFileSync(new URL('../../tools/harness/heroes/sorceress-terror.json', import.meta.url).pathname, 'utf8')).checkpoint as Record<string, any>;

async function player(env: Parameters<typeof testServer>[0] = { BETA_COPY: 'on' }, address = 'beta@example.com') {
  const server = testServer(env);
  const { body } = await signIn(server, address, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' };
  const load = async (mode = 'softcore') => (await (await server.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { version: number; save: Record<string, any>; hash: string };
  const copy = (save: unknown = HERO, replace?: boolean, mode = 'softcore') => server.call('POST', `/v1/save/${mode}/beta-copy`, { headers: auth, body: { save, ...(replace !== undefined && { replace }) } });
  const gold = (amount: number) => server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: amount } });
  return { server, auth, load, copy, gold };
}

describe("the beta's COPY MY LIVE SAVE (HOR-8709)", () => {
  it('takes the live save on a beta account that holds nothing, its version on', async () => {
    const p = await player();
    const answer = await p.copy();
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as { version: number; copied: boolean; replaced?: unknown };
    expect(body.copied).toBe(true);
    expect(body.replaced).toBeUndefined();
    const after = await p.load();
    expect(after.version).toBe(body.version);
    expect(after.save.terror).toEqual(HERO.terror);
    expect(Object.keys(after.save.equippedByClass.sorceress).sort()).toEqual(Object.keys(HERO.equippedByClass.sorceress).sort());
  });

  it('takes it on a beta save loaded but never played', async () => {
    const p = await player();
    await p.load();
    expect((await p.copy()).status).toBe(200);
  });

  it('refuses to replace a beta save that holds progress unless asked, saying what it holds', async () => {
    const p = await player();
    await p.load();
    await p.gold(1234);
    const refused = await p.copy();
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as { error: string; held: { gold: number; upgrades: number; gear: number } };
    expect(body.error).toBe('beta_held');
    expect(body.held.gold).toBe(1234);
    expect((await p.load()).save.gold).toBe(1234);
    const replaced = await p.copy(HERO, true);
    expect(replaced.status).toBe(200);
    expect(((await replaced.json()) as { replaced: { gold: number } }).replaced.gold).toBe(1234);
    expect((await p.load()).save.gold).toBe(HERO.gold);
  });

  it('copies again over its own copy only when asked', async () => {
    const p = await player();
    expect((await p.copy()).status).toBe(200);
    expect((await p.copy()).status).toBe(409);
    expect((await p.copy(HERO, true)).status).toBe(200);
  });

  it('keeps each mode to its own', async () => {
    const p = await player();
    expect((await p.copy(HERO, false, 'hardcore')).status).toBe(400);
    expect((await p.copy({ ...HERO, mode: 'hc' }, false, 'softcore')).status).toBe(400);
    const hardcore = await p.copy({ ...HERO, mode: 'hc' }, false, 'hardcore');
    expect(hardcore.status).toBe(200);
    expect((await p.load('hardcore')).save.mode).toBe('hc');
    expect((await p.load('softcore')).save.terror).not.toEqual(HERO.terror);
  });

  it('refuses what is no save, or one newer than the beta, writing nothing', async () => {
    const p = await player();
    expect((await p.copy([1, 2])).status).toBe(400);
    expect((await p.copy({ gold: 5 })).status).toBe(400);
    expect((await p.copy({ ...HERO, version: 9999 })).status).toBe(400);
    expect((await p.load()).save.terror).not.toEqual(HERO.terror);
  });

  it('brings an older live save up to the beta\'s version', async () => {
    const p = await player();
    // A save one version back: the game's own migration reads it as a device's save from before.
    const fresh = (await p.load()).save;
    expect((await p.copy({ ...HERO, version: fresh.version - 1 }, true)).status).toBe(200);
    expect((await p.load()).save.version).toBe(fresh.version);
  });

  it('is no call at all on live, on the candidate, or with BETA_COPY off, whatever the body', async () => {
    for (const env of [{ ENVIRONMENT: 'live', BETA_COPY: 'on' }, { ENVIRONMENT: 'candidate', BETA_COPY: 'on' }, {}, { BETA_COPY: 'off' }]) {
      const p = await player(env);
      const answer = await p.copy();
      expect(answer.status, JSON.stringify(env)).toBe(404);
      expect(((await answer.json()) as { error: string }).error).toBe('not_found');
      expect((await p.copy('not even a save')).status).toBe(404);
    }
  });

  it('wants a session', async () => {
    const server = testServer({ BETA_COPY: 'on' });
    const answer = await server.call('POST', '/v1/save/softcore/beta-copy', { headers: { 'x-d2s-build': 'dev' }, body: { save: HERO } });
    expect(answer.status).toBe(401);
  });

  it('is refused while online play is shut', async () => {
    const p = await player({ BETA_COPY: 'on', ADMIN_KEY: 'admin-key-for-the-tests-0123456789abcdef' });
    const shut = await p.server.call('POST', '/v1/admin/shut', { headers: { authorization: 'Bearer admin-key-for-the-tests-0123456789abcdef' }, body: { shut: true, reason: 'the test' } });
    expect(shut.status).toBe(200);
    const answer = await p.copy();
    expect(answer.status).toBe(503);
    expect(((await answer.json()) as { error: string }).error).toBe('closed');
  });
});
