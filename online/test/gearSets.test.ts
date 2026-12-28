// HOR-8608 through the account object: a gear set saved and put on (saveActions.ts saveGearSet, wearGearSet) changes the
// server's save and the game's copy alike, to the same hash, and the server takes nothing but the hero and the set's
// place: an item list sent with the action is never read, and a place past the third is no action. Run in Node on
// fakes.ts, as collectTempers.test.ts.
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
const OTHER = 'necromancer';

const gear = (id: string, base: string, type: string, x?: number): Item => ({ id, base, type, rarity: 'magic', name: base, level: 30, mods: [], ...(x !== undefined && { at: { x, y: 0 } }) });

/** A player whose online save `dress` sets, put in the object as its save, at version 0. */
async function player(dress: (save: Save) => void) {
  const server = testServer();
  const { body } = await signIn(server, 'sets@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const fresh = (await load()).save;
  dress(fresh);
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const act = async (base: number, actions: Body[]) => {
    const answer = await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base, actions } });
    return { status: answer.status, body: (await answer.json()) as Answer };
  };
  return { load, act };
}

/** She wears a cap and a ring; a Necromancer wears the amulet her set will name; a sword lies in the first shared tab. */
const camp = (save: Save) => {
  save.equippedByClass = { ...save.equippedByClass, [CLS]: { head: gear('cap-1', 'Cap', 'head'), ring1: gear('ring-1', 'Ring', 'ring'), amulet: gear('amu-1', 'Amulet', 'amulet') } };
  save.stashTabs = { ...save.stashTabs, shared1: [gear('sword-1', 'Short Sword', 'weapon', 0)] };
};

describe('gear sets through the account object (HOR-8608)', () => {
  it('saves a set from her own gear; the copy follows to the same hash', async () => {
    const p = await player(camp);
    const start = await p.load();
    const saved = await p.act(start.version, [{ kind: 'saveGearSet', cls: CLS, index: 1 }]);
    expect(saved.body.refused).toBeUndefined();
    const afterSave = await p.load();
    expect(afterSave.save.gearSets).toEqual({ [CLS]: [null, { worn: { head: 'cap-1', ring1: 'ring-1', amulet: 'amu-1' } }] });
    // The copy, the same action with the server's seed and stamp.
    const copy = structuredClone(start.save);
    expect(commit(copy, { kind: 'saveGearSet', cls: CLS, index: 1, ...saved.body.applied[0] }).ok).toBe(true);
    expect(await saveHash(copy)).toBe(saved.body.hash);
  });

  it('puts a set on from the stash and from another hero, what she wore to her personal tab; the copy follows to the same hash', async () => {
    // The set saved; since then the cap went to the first shared tab, the amulet to the Necromancer, and she wears the sword.
    const p = await player((save) => {
      save.equippedByClass = { ...save.equippedByClass, [CLS]: { weapon: gear('sword-1', 'Short Sword', 'weapon'), ring1: gear('ring-1', 'Ring', 'ring') }, [OTHER]: { amulet: gear('amu-1', 'Amulet', 'amulet') } };
      save.stashTabs = { ...save.stashTabs, shared1: [gear('cap-1', 'Cap', 'head', 0)] };
      save.gearSets = { [CLS]: [null, { worn: { head: 'cap-1', ring1: 'ring-1', amulet: 'amu-1' } }] };
    });
    const before = await p.load();
    expect(before.save.gearSets).toEqual({ [CLS]: [null, { worn: { head: 'cap-1', ring1: 'ring-1', amulet: 'amu-1' } }] });
    const worn = await p.act(before.version, [{ kind: 'wearGearSet', cls: CLS, index: 1 }]);
    expect(worn.body.refused).toBeUndefined();
    const after = await p.load();
    expect(Object.fromEntries(Object.entries(after.save.equippedByClass[CLS]).map(([slot, item]) => [slot, (item as Item).id]))).toEqual({ head: 'cap-1', ring1: 'ring-1', amulet: 'amu-1' });
    expect(after.save.equippedByClass[OTHER].amulet).toBeUndefined();
    expect(after.save.stashTabs[CLS].map((item: Item) => item.id)).toEqual(['sword-1']);
    const followed = structuredClone(before.save);
    const r = commit(followed, { kind: 'wearGearSet', cls: CLS, index: 1, ...worn.body.applied[0] });
    expect(r.ok && r.done.gearSet).toEqual({ moved: 2, off: 1, missing: 0, from: [OTHER] });
    expect(await saveHash(followed)).toBe(worn.body.hash);
  });

  it('never reads an item list sent with the action: the set is the one the save holds', async () => {
    const p = await player(camp);
    const start = await p.load();
    const forged = await p.act(start.version, [
      { kind: 'saveGearSet', cls: CLS, index: 0, set: { worn: { head: 'not-hers' } } },
      { kind: 'wearGearSet', cls: CLS, index: 0, items: [gear('made-up', 'Shako', 'head')] },
    ]);
    expect(forged.body.refused).toBeUndefined();
    const after = await p.load();
    expect(after.save.gearSets).toEqual({ [CLS]: [{ worn: { head: 'cap-1', ring1: 'ring-1', amulet: 'amu-1' } }] });
    expect(JSON.stringify(after.save)).not.toContain('made-up');
    expect(JSON.stringify(after.save)).not.toContain('not-hers');
  });

  it('refuses a set place past the third as no action the game sends, and a set never saved, the save as it was', async () => {
    const p = await player(camp);
    const start = await p.load();
    const past = await p.act(start.version, [{ kind: 'wearGearSet', cls: CLS, index: 3 }]);
    expect(past.status).toBe(400);
    const none = await p.act(start.version, [{ kind: 'wearGearSet', cls: CLS, index: 2 }]);
    expect(none.body.refused).toEqual({ at: 0, error: 'nothing' });
    const after = await p.load();
    expect(after.version).toBe(start.version);
    expect(after.save.gearSets).toBeUndefined();
  });
});
