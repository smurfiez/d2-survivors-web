// HOR-9247 (the owner, 8 Dec: "Items players already Cleaned would reopen too"): until it, Clean kept a doubled item's
// god tier mark, so an item doubled and Cleaned on live holds the mark and no doubling, its Hellforge closed. SAVE_VERSION
// 25 brings each online save through the server's upgrade, which takes the marks off such an item once (forge.ts
// reopenCleaned): on the account's next load it is open to the Hellforge again at its cap, and an item that still holds
// its doubling is as it was.
import { describe, expect, it } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Item = Record<string, any>;

// The game's modules by path, so the online type check (no DOM) doesn't read the browser game through them.
const game = {
  meta: '../../src/game/meta.ts',
  forgeView: '../../src/game/forgeView.ts',
  itemCheck: '../../src/game/online/itemCheck.ts',
};
const { SAVE_VERSION, HELLFORGE_CLEAN_VERSION } = (await import(game.meta)) as { SAVE_VERSION: number; HELLFORGE_CLEAN_VERSION: number };
const { anvilView } = (await import(game.forgeView)) as { anvilView(item: Item, essences: number, cls?: string, clvl?: number): { hellforge: { open: boolean; used: boolean } } };
const { forgeFault } = (await import(game.itemCheck)) as { forgeFault(item: Item): string | null };

const CLS = 'sorceress';
/** A rare ring of 3 temper lines (its cap 6, twice it 12) with `forge`. */
const ring = (id: string, forge: Record<string, unknown>): Item => ({
  id, base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40,
  mods: [{ stat: 'strength', value: 10 }, { stat: 'fcr', value: 11 }, { stat: 'fireResist', value: 12 }],
  forge,
});

describe('an online save from live, as the server brings it to version 25', () => {
  it('reopens the items Cleaned after their doubling, keeps a doubling closed, and does it once', async () => {
    expect(HELLFORGE_CLEAN_VERSION).toBe(25);
    const server = testServer();
    const { body } = await signIn(server, 'cleaned@example.com', { session: 'bearer' });
    const auth = { authorization: `Bearer ${body.session.token!}` };
    const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
    const save = (await load()).save;
    // As live's server holds it (20261207.1, version 24): a doubled ring worn, one Cleaned and tempered back to its cap
    // beside it, one Cleaned and bare in the inventory, a failed one tempered back in the stash.
    save.version = 24;
    save.equippedByClass = {
      ...save.equippedByClass,
      [CLS]: { ...(save.equippedByClass?.[CLS] ?? {}), ring1: ring('kring0000012', { t: { m0: 8, m1: 4 }, hf: 1, g: 1 }), ring2: ring('kring0000006', { t: { m0: 4, m1: 2 }, hf: 1, g: 1 }) },
    };
    save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [{ ...ring('kring0000000', { hf: 1, g: 1 }), at: { x: 0, y: 0 } }] };
    save.stashTabs = { ...save.stashTabs, shared1: [{ ...ring('kring0000002', { t: { m0: 2 }, hf: 1 }), at: { x: 0, y: 0 } }] };
    server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));

    const first = await load();
    expect(first.save.version).toBe(SAVE_VERSION);
    const worn = first.save.equippedByClass[CLS];
    expect(worn.ring1.forge).toEqual({ t: { m0: 8, m1: 4 }, hf: 1, g: 1 });
    expect(anvilView(worn.ring1, 9, CLS, 40).hellforge).toMatchObject({ open: false, used: true });
    expect(worn.ring2.forge).toEqual({ t: { m0: 4, m1: 2 } });
    expect(anvilView(worn.ring2, 9, CLS, 40).hellforge).toMatchObject({ open: true, used: false });
    expect(first.save.inventoryByClass[CLS][0].forge).toBeUndefined();
    expect(first.save.stashTabs.shared1[0].forge).toEqual({ t: { m0: 2 }, hf: 1 });
    for (const item of [worn.ring1, worn.ring2, first.save.inventoryByClass[CLS][0], first.save.stashTabs.shared1[0]]) expect(forgeFault(item)).toBeNull();
    // Loaded again: as it was, no second migration.
    const again = await load();
    expect(again.version).toBe(first.version);
    expect(again.save).toEqual(first.save);
  });
});
