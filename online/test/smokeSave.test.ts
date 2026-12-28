// Staging's smoke key sets an account's save whole (HOR-7810): the beta update's honest Terror clear
// (tools/replay/updateClear.ts) gives its own account a hero who beat Hell's Baal, so a tier plays to the board. Only with
// the smoke key, only on staging: a player's call, or live's, is answered as if there were no such call.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';

const HERO = JSON.parse(readFileSync(new URL('../../tools/harness/heroes/sorceress-terror.json', import.meta.url).pathname, 'utf8')).checkpoint as Record<string, any>;

async function player(env: Parameters<typeof testServer>[0] = {}) {
  const server = testServer(env);
  const { body } = await signIn(server, 'gate@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Record<string, any> };
  const put = (headers: Record<string, string>, save: unknown = HERO) => server.call('POST', '/v1/save/softcore/smoke-save', { headers: { ...auth, ...headers }, body: { save } });
  return { load, put };
}

describe("the smoke key's whole save (HOR-7810)", () => {
  it('makes the save the hero given, its version on', async () => {
    const p = await player();
    const before = await p.load();
    const answer = await p.put({ 'x-d2s-smoke': 'test-smoke-key' });
    expect(answer.status).toBe(200);
    const after = await p.load();
    expect(after.version).toBeGreaterThan(before.version);
    expect(after.save.terror).toEqual(HERO.terror);
    expect(Object.keys(after.save.equippedByClass.sorceress).sort()).toEqual(Object.keys(HERO.equippedByClass.sorceress).sort());
  });

  it("is no call at all without the smoke key, with a wrong one, or on live", async () => {
    const p = await player();
    expect((await p.put({})).status).toBe(404);
    expect((await p.put({ 'x-d2s-smoke': 'not-the-key' })).status).toBe(404);
    expect((await p.load()).save.terror).not.toEqual(HERO.terror);
    const live = await player({ ENVIRONMENT: 'live' });
    expect((await live.put({ 'x-d2s-smoke': 'test-smoke-key' })).status).toBe(404);
  });

  it('refuses what is no save', async () => {
    const p = await player();
    expect((await p.put({ 'x-d2s-smoke': 'test-smoke-key' }, [1, 2])).status).toBe(400);
    expect((await p.put({ 'x-d2s-smoke': 'test-smoke-key' }, { gold: 5 })).status).toBe(400);
  });
});
