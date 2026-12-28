// Tyrael's wings and the golden glow carried over from the device's offline saves (HOR-7088; the design, section 10):
// only from a clean save, once an account, and each save by one account only. Run in Node on fakes.ts.
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Server = ReturnType<typeof testServer>;

/** A signed-in player's claim and save calls. */
async function player(server: Server, address: string) {
  const { body } = await signIn(server, address, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token}` };
  const claim = async (saves: unknown[]) => {
    const answer = await server.call('POST', '/v1/claim', { headers: auth, body: { saves } });
    return { status: answer.status, body: (await answer.json()) as { granted: { mode: string; wings: boolean; glow: string[] }[]; refused: { mode: string; why: string }[]; error?: string } };
  };
  const save = async (mode: string) => ((await (await server.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { save: Record<string, any> }).save;
  const me = async () => ((await (await server.call('GET', '/v1/me', { headers: auth })).json()) as { account: { claimed: boolean } }).account;
  return { auth, claim, save, me, account: body.account };
}

/** An offline save as the game reads it for a claim. */
const offline = (over: Record<string, unknown> = {}) => ({ mode: 'softcore', born: 1_790_000_000, heroes: ['h1', 'h2'], wings: true, glow: ['sorceress'], edited: false, ...over });

describe('wings and glow carried over', () => {
  it('a clean save grants its wings and glow to that mode, once', async () => {
    const server = testServer();
    const p = await player(server, 'clean@example.com');
    expect((await p.me()).claimed).toBe(false);
    const { status, body } = await p.claim([offline(), offline({ mode: 'hardcore', born: 1_790_000_100, heroes: ['h9'], wings: false, glow: ['barbarian', 'paladin'] })]);
    expect(status).toBe(200);
    expect(body.granted).toEqual([
      { mode: 'softcore', wings: true, glow: ['sorceress'] },
      { mode: 'hardcore', wings: false, glow: ['barbarian', 'paladin'] },
    ]);
    const soft = await p.save('softcore');
    expect(soft.light).toEqual({ shards: 10, wings: true });
    expect(soft.heroes).toEqual({ sorceress: { glow: true } });
    const hard = await p.save('hardcore');
    expect(hard.light).toBeUndefined();
    expect(hard.heroes).toEqual({ barbarian: { glow: true }, paladin: { glow: true } });
    expect((await p.me()).claimed).toBe(true);
    // Once an account: a second claim, even of another save, is refused.
    const again = await p.claim([offline({ born: 1_790_000_200, heroes: ['other'] })]);
    expect([again.status, again.body.error]).toEqual([409, 'claimed']);
  });

  it('an edited save grants nothing, and the account keeps its claim', async () => {
    const server = testServer();
    const p = await player(server, 'edited@example.com');
    const { body } = await p.claim([offline({ edited: true })]);
    expect(body).toEqual({ granted: [], refused: [{ mode: 'softcore', why: 'edited' }] });
    expect((await p.save('softcore')).light).toBeUndefined();
    expect((await p.me()).claimed).toBe(false);
    // A clean save afterwards still claims.
    expect((await p.claim([offline({ born: 1_790_000_300 })])).body.granted).toHaveLength(1);
  });

  it('a save another account claimed grants nothing to a second', async () => {
    const server = testServer();
    const first = await player(server, 'first@example.com');
    const second = await player(server, 'second@example.com');
    expect((await first.claim([offline()])).body.granted).toHaveLength(1);
    // The same save, its heroes in another order: the same save.
    const { body } = await second.claim([offline({ heroes: ['h2', 'h1'] })]);
    expect(body).toEqual({ granted: [], refused: [{ mode: 'softcore', why: 'taken' }] });
    expect((await second.save('softcore')).light).toBeUndefined();
    expect((await second.me()).claimed).toBe(false);
    // Deleting the first account lets the save go: it's claimed again by the one account left.
    expect((await server.call('DELETE', '/v1/me', { headers: first.auth })).status).toBe(200);
    expect((await second.claim([offline()])).body.granted).toHaveLength(1);
  });

  it('a save with nothing earned, or no identity, grants nothing and spends no claim', async () => {
    const server = testServer();
    const p = await player(server, 'nothing@example.com');
    const { body } = await p.claim([offline({ wings: false, glow: [] }), offline({ mode: 'hardcore', born: 0, heroes: [] })]);
    expect(body.refused).toEqual([
      { mode: 'softcore', why: 'nothing' },
      { mode: 'hardcore', why: 'unknown' },
    ]);
    expect((await p.me()).claimed).toBe(false);
  });

  it('refuses a claim the game never sends', async () => {
    const server = testServer();
    const p = await player(server, 'bad@example.com');
    for (const saves of [
      [offline({ glow: ['cow'] })],
      [offline({ born: -1 })],
      [offline({ heroes: [{}] })],
      [offline(), offline()],
      [offline({ mode: 'ladder' })],
      [offline(), offline({ mode: 'hardcore' }), offline({ mode: 'softcore' })],
    ]) {
      const { status, body } = await p.claim(saves);
      expect([status, body.error]).toEqual([400, 'bad_claim']);
    }
    expect((await server.call('POST', '/v1/claim', { body: { saves: [] } })).status).toBe(401);
  });
});
