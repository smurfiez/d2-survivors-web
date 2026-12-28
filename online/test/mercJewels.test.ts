// HOR-8679 through the account object: the hireling's amulet and two rings go on and come off by the same hand's
// actions as his other slots (HOR-7594: equip, wear, unequip on his doll), on the server's save and the game's copy to
// the same hash; one that doesn't fit is refused and changes nothing, and a slot no hireling has is no action. Run in
// Node on fakes.ts, as saves.test.ts, where this checkout has the extraction's hirelings' table.
import { describe, expect, it } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { hirelingsTable } from './bindings.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
type Doll = { worn: Save; doll: unknown };
interface Answer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
}

// The game's own code, by a name the type-check doesn't follow (fakes.ts says why).
const game = {
  actions: '../../src/game/saveActions.ts',
  meta: '../../src/game/meta.ts',
  doll: '../../src/game/mercDollOn.ts',
  paperDoll: '../../src/game/paperDoll.ts',
};
const { commit } = (await import(game.actions)) as { commit(save: Save, action: Body & { seed: number; stamp?: number }, env?: unknown): Result };
const { heroGear } = (await import(game.meta)) as { heroGear(save: Save): (cls: string, owner: string) => Doll | null };
const { hirelingDoll } = (await import(game.doll)) as { hirelingDoll(save: Save, cls: string, owner: string, hirelings: unknown, level?: number): Doll | null };
const { HERO } = (await import(game.paperDoll)) as { HERO: string };

const HIRELINGS = hirelingsTable();
/** The dolls the game's copy commits with, as Game.ts actionEnv builds them: his from his table at the save's level. */
const ENV = { gear: (save: Save) => (cls: string, owner: string) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, HIRELINGS)) };

const CLS = 'sorceress';
const ROGUE = 'rogue';
const item = (id: string, base: string, type: string, x: number) => ({ id, base, type, rarity: 'magic', name: base, level: 20, mods: [], at: { x, y: 0 } });

/** A player whose save has a Rogue fighting for her Sorceress and two rings, an amulet and a sword in her inventory. */
async function player() {
  const server = testServer();
  const { body } = await signIn(server, 'jewels@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const fresh = (await load()).save;
  fresh.mercs = { [CLS]: { active: ROGUE, hired: { [ROGUE]: { name: 3, picks: ['fireArrow', 'innerSight'] } } } };
  fresh.inventoryByClass = { ...fresh.inventoryByClass, [CLS]: [item('ring-a', 'Ring', 'ring', 0), item('ring-b', 'Ring', 'ring', 1), item('amu-a', 'Amulet', 'amulet', 2), item('sword-a', 'Short Sword', 'weapon', 3)] };
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const act = async (base: number, actions: Body[]) => {
    const answer = await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base, actions } });
    return { status: answer.status, body: (await answer.json()) as Answer };
  };
  return { load, act };
}

const worn = (save: Save) => Object.fromEntries(Object.entries(save.mercs[CLS].hired[ROGUE].worn ?? {}).map(([slot, it]) => [slot, (it as Save).id]));

describe.skipIf(!HIRELINGS)("the hireling's amulet and rings through the account object (HOR-8679)", () => {
  it('two rings and an amulet go on him, a ring comes off; each step the copy follows to the same hash', async () => {
    const p = await player();
    let { version, save: copy } = await p.load();
    const steps: Body[] = [
      { kind: 'equip', cls: CLS, owner: ROGUE, item: 'ring-a', stash: false },
      { kind: 'equip', cls: CLS, owner: ROGUE, item: 'ring-b', stash: false },
      { kind: 'equip', cls: CLS, owner: ROGUE, item: 'amu-a', stash: false },
      { kind: 'unequip', cls: CLS, owner: ROGUE, slot: 'ring1' },
      // Picked up from her inventory and worn on his second ring's slot, the ring there coming up into her hand.
      { kind: 'pickUp', cls: CLS, item: 'ring-a', from: { grid: 'inventory', x: 0, y: 0 } },
      { kind: 'wear', cls: CLS, owner: ROGUE, slot: 'ring2' },
      { kind: 'putBack' },
    ];
    for (const [i, step] of steps.entries()) {
      const { status, body } = await p.act(version, [step]);
      expect([i, status, body.refused]).toEqual([i, 200, undefined]);
      const r = commit(copy, { ...step, ...body.applied[0] }, ENV);
      expect([i, r.ok]).toEqual([i, true]);
      expect([i, await saveHash(copy)]).toEqual([i, body.hash]);
      version = body.version;
      if (i === 2) expect(worn(copy)).toEqual({ ring1: 'ring-a', ring2: 'ring-b', amulet: 'amu-a' });
    }
    expect(worn((await p.load()).save)).toEqual({ ring2: 'ring-a', amulet: 'amu-a' });
  });

  it('refuses a sword on his ring and a ring on his weapon, the save as it was; a slot no hireling has is no action', async () => {
    const p = await player();
    const start = await p.load();
    const sword = await p.act(start.version, [
      { kind: 'pickUp', cls: CLS, item: 'sword-a', from: { grid: 'inventory', x: 3, y: 0 } },
      { kind: 'wear', cls: CLS, owner: ROGUE, slot: 'ring1' },
    ]);
    expect(sword.body.refused).toEqual({ at: 1, error: 'fit' });
    const ring = await p.act(sword.body.version, [{ kind: 'putBack' }, { kind: 'equip', cls: CLS, owner: ROGUE, item: 'ring-a', stash: false, slot: 'weapon' }]);
    // A slot the ring doesn't fit is passed over for the one it does (saveActions.ts equip, as the hero's right-click).
    expect(ring.body.refused).toBeUndefined();
    expect(worn((await p.load()).save)).toEqual({ ring1: 'ring-a' });
    const odd = await p.act(ring.body.version, [{ kind: 'unequip', cls: CLS, owner: ROGUE, slot: 'ring3' }]);
    expect(odd.status).toBe(400);
  });
});
