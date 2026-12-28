// HOR-8400 through the account object: the stash's Collect (saveActions.ts `collectAll`) never takes a copy Charsi's
// Forge tempered or upgraded, on the server's save as on the game's copy. A player online set a fresh Mara's
// Kaleidoscope apart and pressed Collect all, and the one tempered before went into the Uniques tab out of the
// inventory instead (the owner, 21 Nov: "tempers shouldn't be lost"). Run in Node on fakes.ts, as forge.test.ts.
import { describe, expect, it } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Item = Record<string, any>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
interface Answer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
}

// The game's own code, by a name the type-check doesn't follow (fakes.ts says why).
const game = { actions: '../../src/game/saveActions.ts' };
const { commit } = (await import(game.actions)) as {
  commit(save: Save, action: Body & { seed: number; stamp?: number }): Result;
};

const CLS = 'sorceress';
const TEMPERED = { t: { s1: 3 } };

/** A Mara's Kaleidoscope of `res` to every resistance, with `forge`'s work on it, lying at `x`. */
const mara = (id: string, res: number, x: number, forge?: Record<string, unknown>): Item => ({
  id,
  base: 'Amulet',
  type: 'amulet',
  rarity: 'unique',
  name: "Mara's Kaleidoscope",
  level: 60,
  mods: [],
  stats: [{ stat: 'item_allskills', value: 2 }, ...['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value: res }))],
  at: { x, y: 0 },
  ...(forge && { forge }),
});

/** A player whose online save `dress` sets, put in the object as its save, at version 0. */
async function player(dress: (save: Save) => void) {
  const server = testServer();
  const { body } = await signIn(server, 'collect@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const fresh = (await load()).save;
  dress(fresh);
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const act = async (actions: Body[]) => {
    const answer = await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: 0, actions } });
    return (await answer.json()) as Answer;
  };
  return { load, act };
}

/**
 * The tempered copy in her inventory, and with `fresh` a fresh one beside it and another set apart in the first shared
 * tab: Collect takes from the inventory alone since HOR-8407, so the one set apart stays where she put it.
 */
const camp = (fresh: boolean) => (save: Save) => {
  const tempered = mara('mara-tempered', 30, 2, TEMPERED);
  save.inventoryByClass = { ...save.inventoryByClass, [CLS]: fresh ? [mara('mara-fresh', 20, 0), tempered] : [tempered] };
  save.stashTabs = { ...save.stashTabs, shared1: fresh ? [mara('mara-apart', 25, 0)] : [] };
};

const collect: Body = { kind: 'collectAll', cls: CLS };

describe('Collect through the account object (HOR-8400)', () => {
  it('puts the fresh copy in, leaves the tempered one in the inventory with its tempers and the one set apart in its tab; the copy follows', async () => {
    const p = await player(camp(true));
    const before = await p.load();
    const body = await p.act([collect]);
    expect(body.refused).toBeUndefined();
    const { save } = await p.load();
    expect(save.uniques.map((item: Item) => item.id)).toEqual(['mara-fresh']);
    expect(save.inventoryByClass[CLS]).toEqual([expect.objectContaining({ id: 'mara-tempered', forge: TEMPERED, at: { x: 2, y: 0 } })]);
    expect(save.stashTabs.shared1).toEqual([expect.objectContaining({ id: 'mara-apart' })]);
    // The game's copy, the same action with the server's seed and stamp: the same save to the byte.
    const copy = structuredClone(before.save);
    const [{ seed, stamp }] = body.applied;
    expect(commit(copy, { ...collect, seed, stamp }).ok).toBe(true);
    expect(await saveHash(copy)).toBe(body.hash);
  });

  it('with only the tempered copy, refuses with nothing to put in, and the save stays as it was', async () => {
    const p = await player(camp(false));
    const before = await p.load();
    const body = await p.act([collect]);
    expect(body.refused).toEqual({ at: 0, error: 'nothing' });
    const after = await p.load();
    expect(after.version).toBe(before.version);
    expect(after.save.uniques).toBeUndefined();
    expect(after.save.inventoryByClass[CLS]).toEqual([expect.objectContaining({ id: 'mara-tempered', forge: TEMPERED })]);
  });
});
