// Charsi's Forge online (HOR-7092): every try a save action the account object rolls from its own seed (saveActions.ts
// `forge`), never the device's, so a save put back or a page reloaded rolls nothing again. Run in Node on fakes.ts,
// the game's rules put in as the Worker's entry puts them, and the game's copy following through its sync.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountObject, FORGE_PRUNE } from '../src/account.ts';
import { LOGS_KEPT_MS } from '../src/replays.ts';
import { saveHash } from '../src/saveHash.ts';
import { FakeStorage } from './bindings.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Item = Record<string, any>;
type Result = { ok: true; done: Record<string, any>; drew: boolean } | { ok: false; error: string };
interface Answer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
  save?: Save;
  error?: string;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = {
  actions: '../../src/game/saveActions.ts',
  items: '../../src/game/items.ts',
  forge: '../../src/game/forge.ts',
  rules: '../../src/leaderboard/forge.ts',
  random: '../../src/game/simRandom.ts',
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
};
const { apply, commit } = (await import(game.actions)) as {
  apply(save: Save, action: Body & { seed: number; stamp?: number }): Result & { save: Save };
  commit(save: Save, action: Body & { seed: number; stamp?: number }): Result;
};
const { makeEssence, TERROR_ESSENCE, ESSENCE } = (await import(game.items)) as { makeEssence(level: number, count: number, base?: string): Item; TERROR_ESSENCE: string; ESSENCE: string };
const { itemTemperLines } = (await import(game.forge)) as { itemTemperLines(item: Item): { key: string }[] };
const { temperDraw, hellforgeOutcome, hellforged, withTemper } = (await import(game.rules)) as {
  temperDraw(lines: { key: string }[], held: number, take: number, pick: number): { key: string } | null;
  hellforgeOutcome(draw: number): 'brick' | 'god';
  hellforged(forge: unknown, outcome: 'brick' | 'god'): Record<string, any>;
  withTemper(forge: unknown, key: string): Record<string, any>;
};
const { SimRandom } = (await import(game.random)) as { SimRandom: new (seed: number) => { next(): number } };
const { OnlineSync } = (await import(game.sync)) as {
  OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => { act(body: Body, env?: unknown, again?: () => void): Result; flush(): Promise<void>; rolling: boolean };
};
const { OnlineClient } = (await import(game.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> } };

const CLS = 'sorceress';

/** A rare Cap with three lines a temper raises, worn or carried; a magic ring; a unique ring. */
const cap = (forge?: Record<string, unknown>): Item => ({
  id: 'forge-cap',
  base: 'Cap',
  type: 'helm',
  rarity: 'rare',
  name: 'Grim Visor',
  level: 40,
  mods: [
    { stat: 'strength', value: 10 },
    { stat: 'life', value: 30 },
    { stat: 'fireResist', value: 20 },
  ],
  ...(forge && { forge }),
});
const magicRing = (): Item => ({ id: 'forge-ring', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 30, mods: [{ stat: 'life', value: 15 }], at: { x: 2, y: 0 } });
const uniqueCap = (): Item => ({ id: 'forge-unique', base: 'Cap', type: 'helm', rarity: 'unique', name: "Biggin's Bonnet", level: 30, mods: [{ stat: 'life', value: 15 }], at: { x: 4, y: 0 } });
/** `n` Burning Essences of Terror as the save's essences' count holds them (HOR-8315): a stack off every grid. */
const essences = (n: number): Item => ({ ...makeEssence(40, n, TERROR_ESSENCE), id: 'terror-0-3' });

/** A player whose online save holds `dress`'s items, put in the object as its save (no call does that), at version 0. */
async function player(dress: (save: Save) => void) {
  const server = testServer();
  const { body } = await signIn(server, 'forge@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}` };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const fresh = (await load()).save;
  dress(fresh);
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const act = async (base: number, actions: Body[]) => {
    const answer = await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base, actions } });
    return { status: answer.status, body: (await answer.json()) as Answer };
  };
  return { server, token, load, act };
}

/** Her cap worn, `n` Burning Essences of Terror in the save's count (HOR-8315). */
const wearing = (forge?: Record<string, unknown>, n = 20) => (save: Save) => {
  save.equippedByClass = { ...save.equippedByClass, [CLS]: { head: cap(forge) } };
  save.essences = n > 0 ? [essences(n)] : undefined;
};
/** Her cap carried, as `wearing` otherwise. */
const carrying = (forge?: Record<string, unknown>, n = 20) => (save: Save) => {
  save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [{ ...cap(forge), at: { x: 0, y: 0 } }, magicRing(), uniqueCap()] };
  save.essences = n > 0 ? [essences(n)] : undefined;
};

const terrorIn = (save: Save) => ((save.essences ?? []) as Item[]).filter((it) => it.base === TERROR_ESSENCE).reduce((sum, it) => sum + (it.count ?? 1), 0);
const headOf = (save: Save): Item => save.equippedByClass?.[CLS]?.head;
const capIn = (save: Save): Item => headOf(save) ?? (save.inventoryByClass[CLS] as Item[]).find((it) => it.id === 'forge-cap')!;
const forge = (act: string, item = 'forge-cap'): Body => ({ kind: 'forge', cls: CLS, item, act });

describe("Charsi's Forge through the account object", () => {
  it("tempers by the server's seed: the line the Forge's rules draw from it, the essence spent, the copy following", async () => {
    const p = await player(wearing());
    const before = await p.load();
    const { status, body } = await p.act(0, [forge('temper')]);
    expect(status).toBe(200);
    expect(body.refused).toBeUndefined();
    const [{ seed, stamp }] = body.applied;
    const { save } = await p.load();
    // The outcome is the seed's: the first temper always takes (100%), on the line its draws pick.
    const r = new SimRandom(seed);
    const line = temperDraw(itemTemperLines(cap()), 0, r.next(), r.next())!;
    expect(headOf(save).forge).toEqual({ t: { [line.key]: 1 } });
    expect(terrorIn(save)).toBe(19);
    // The game's copy, the same action with the server's seed and stamp: the same save to the byte.
    const copy = structuredClone(before.save);
    const followed = commit(copy, { ...forge('temper'), seed, stamp });
    expect(followed.ok && followed.done.forge).toEqual({ outcome: 'took', line: line.key });
    expect(followed.ok && followed.done.gear).toEqual([{ cls: CLS, owner: 'hero' }]);
    expect(await saveHash(copy)).toBe(body.hash);
  });

  it('every try after it by its own seed: one that misses still costs its essence, the tempers held to the rules', async () => {
    const p = await player(wearing(undefined, 40));
    let version = 0;
    let held: Record<string, any> = {};
    for (let i = 0; i < 25; i++) {
      const { body } = await p.act(version, [forge('temper')]);
      version = body.version;
      if (body.refused) {
        // Temper stops at the cap's own cap, 2 a temper line (HOR-7782): 6 on its 3. Refused, nothing spent.
        expect(body.refused.error).toBe('forge:full');
        expect(Object.values(held.t).reduce((a: number, b) => a + (b as number), 0)).toBe(6);
        break;
      }
      const r = new SimRandom(body.applied[0].seed);
      const tempers = Object.values(held.t ?? {}).reduce((a: number, b) => a + (b as number), 0) as number;
      const took = temperDraw(itemTemperLines(cap()), tempers, r.next(), r.next());
      held = took ? withTemper(held, took.key) : { ...held };
      expect(headOf((await p.load()).save).forge ?? {}).toEqual(held);
    }
    const { save } = await p.load();
    expect(terrorIn(save)).toBe(40 - version);
  });

  it('cleans: every temper off for 1 essence, its upgrade kept and its Hellforge open again (HOR-9247), nothing given back', async () => {
    const p = await player(wearing({ t: { m0: 3, m1: 2 }, up: 1, hf: 1 }));
    const { body } = await p.act(0, [forge('clean')]);
    expect(body.refused).toBeUndefined();
    const { save } = await p.load();
    expect(headOf(save).forge).toEqual({ up: 1 });
    expect(terrorIn(save)).toBe(19);
    // Nothing left to clean: refused, nothing spent.
    const again = await p.act(body.version, [forge('clean')]);
    expect(again.body.refused).toEqual({ at: 0, error: 'forge:nothing' });
    expect(terrorIn(again.body.save!)).toBe(19);
  });

  it("Hellforges at the item's own cap (6 on its 3 lines, HOR-7782) by the server's seed: a brick waits for the cap again, a god tier closes it", async () => {
    const p = await player(wearing({ t: { m0: 4, m2: 2 } }));
    const { body } = await p.act(0, [forge('hellforge')]);
    expect(body.refused).toBeUndefined();
    const fate = hellforgeOutcome(new SimRandom(body.applied[0].seed).next());
    const { save } = await p.load();
    expect(headOf(save).forge).toEqual(hellforged({ t: { m0: 4, m2: 2 } }, fate));
    expect(terrorIn(save)).toBe(19);
    // A brick no longer uses it up (HOR-9015): under its cap again, it waits for the cap; a god tier is done for good.
    const again = await p.act(body.version, [forge('hellforge')]);
    expect(again.body.refused).toEqual({ at: 0, error: fate === 'brick' ? 'forge:not_yet' : 'forge:used' });
  });

  it('takes a second Hellforge after a brick, the item tempered back to its cap, an item bricked before HOR-9015 alike (HOR-9015)', async () => {
    // A brick (`hf`) tempered back up to its cap of 6: what an old save holds after its brick, and a new one alike.
    const p = await player(wearing({ t: { m0: 4, m2: 2 }, hf: 1 }));
    const before = (await p.load()).save;
    const { body } = await p.act(0, [forge('hellforge')]);
    expect(body.refused).toBeUndefined();
    const [{ seed, stamp }] = body.applied;
    const fate = hellforgeOutcome(new SimRandom(seed).next());
    const { save } = await p.load();
    expect(headOf(save).forge).toEqual(hellforged({ t: { m0: 4, m2: 2 }, hf: 1 }, fate));
    expect(terrorIn(save)).toBe(19);
    // The game's copy commits the same try from the server's seed: the same save to the byte.
    const copy = structuredClone(before);
    const followed = commit(copy, { ...forge('hellforge'), seed, stamp });
    expect(followed.ok && followed.done.forge).toEqual({ outcome: fate });
    expect(await saveHash(copy)).toBe(body.hash);
  });

  it('refuses a second Hellforge after a god tier, nothing spent, an upgraded one too (HOR-9015)', async () => {
    const p = await player(wearing({ t: { m0: 8, m2: 4 }, up: 1, hf: 1 }));
    const { body } = await p.act(0, [forge('hellforge')]);
    expect(body.refused).toEqual({ at: 0, error: 'forge:used' });
    expect(terrorIn(body.save!)).toBe(20);
    expect(headOf(body.save!).forge).toEqual({ t: { m0: 8, m2: 4 }, up: 1, hf: 1 });
  });

  it("refuses an item at its cap that still holds its god tier's mark (`g`, HOR-9015): a state from before HOR-9247, which a save coming up to version 25 unmarks", async () => {
    const p = await player(wearing({ t: { m0: 4, m2: 2 }, hf: 1, g: 1 }));
    const { body } = await p.act(0, [forge('hellforge')]);
    expect(body.refused).toEqual({ at: 0, error: 'forge:used' });
    expect(terrorIn(body.save!)).toBe(20);
  });

  it('refuses every Forge try on a version 22 save the server could not bring up yet, nothing spent (HOR-9015)', async () => {
    // A run open, a failed upgrade or no item tables skips the migration (account.ts), and actions still apply: an
    // unmarked god tier would read as a brick and double again.
    const p = await player((save) => {
      wearing({ t: { m0: 8, m2: 4 }, hf: 1 })(save);
      save.version = 22;
    });
    const [object] = [...p.server.accounts.objects.entries()].filter(([n]) => n.endsWith(':softcore')).map(([, held]) => held.object as unknown as { upgradeFailed: number | null });
    object.upgradeFailed = 0;
    const { save, version } = await p.load();
    expect(save.version).toBe(22);
    for (const act of ['hellforge', 'temper', 'clean']) {
      const { body } = await p.act(version, [forge(act)]);
      expect(body.refused).toEqual({ at: 0, error: 'shut' });
    }
    const after = (await p.load()).save;
    expect(headOf(after).forge).toEqual({ t: { m0: 8, m2: 4 }, hf: 1 });
    expect(terrorIn(after)).toBe(20);
  });

  it("marks an old god tier as the server brings a version 22 save up, and refuses it the Hellforge after (HOR-9015)", async () => {
    const p = await player((save) => {
      wearing({ t: { m0: 8, m2: 4 }, hf: 1 })(save);
      save.version = 22;
    });
    const { save, version } = await p.load();
    expect(headOf(save).forge).toEqual({ t: { m0: 8, m2: 4 }, hf: 1, g: 1 });
    const { body } = await p.act(version, [forge('hellforge')]);
    expect(body.refused).toEqual({ at: 0, error: 'forge:used' });
  });

  it('refuses the Hellforge under the item\'s cap, and Temper on a magic item, nothing spent', async () => {
    const p = await player(carrying({ t: { m0: 5 } }));
    const under = await p.act(0, [forge('hellforge')]);
    expect(under.body.refused).toEqual({ at: 0, error: 'forge:not_yet' });
    const magic = await p.act(0, [forge('temper', 'forge-ring')]);
    expect(magic.body.refused).toEqual({ at: 0, error: 'forge:magic' });
    expect(terrorIn(magic.body.save!)).toBe(20);
  });

  it("upgrades a rare one base up for 3 essences, then 6, its tempers kept; never a unique, and never past elite", async () => {
    const p = await player(carrying({ t: { m1: 2 } }));
    const first = await p.act(0, [forge('upgrade')]);
    expect(first.body.refused).toBeUndefined();
    // Nothing drawn: any seed gives the same, so the copy commits it at once and the server checks it as a move.
    expect(apply(structuredClone((await p.load()).save), { ...forge('upgrade'), seed: 0 }).ok).toBe(true);
    let { save } = await p.load();
    expect(capIn(save).forge).toEqual({ t: { m1: 2 }, up: 1 });
    expect(capIn(save).base).toBe('Cap');
    expect(terrorIn(save)).toBe(17);
    const second = await p.act(first.body.version, [forge('upgrade')]);
    expect(second.body.refused).toBeUndefined();
    ({ save } = await p.load());
    expect(capIn(save).forge).toEqual({ t: { m1: 2 }, up: 2 });
    expect(terrorIn(save)).toBe(11);
    expect((await p.act(second.body.version, [forge('upgrade')])).body.refused).toEqual({ at: 0, error: 'forge:no_upgrade' });
    expect((await p.act(second.body.version, [forge('upgrade', 'forge-unique')])).body.refused).toEqual({ at: 0, error: 'forge:no_upgrade' });
  });

  it("refuses a try she can't pay for, on an item she doesn't have, or on what the Forge doesn't take", async () => {
    const p = await player(carrying(undefined, 1));
    // Larzuk's Essence doesn't pay: only the Burning Essence of Terror.
    const short = await p.act(0, [forge('upgrade')]);
    expect(short.body.refused).toEqual({ at: 0, error: 'essence' });
    expect((await p.act(0, [forge('temper', 'no-such-item')])).body.refused).toEqual({ at: 0, error: 'gone' });
    // An essence is in no place the anvil looks (HOR-8315: the count, off every grid).
    expect((await p.act(0, [forge('temper', 'terror-0-3')])).body.refused).toEqual({ at: 0, error: 'gone' });
    expect(ESSENCE).not.toBe(TERROR_ESSENCE);
  });

  it("takes no outcome from the game: a try naming one is rolled by the server all the same, and a made-up service is refused", async () => {
    const p = await player(wearing({ t: { m0: 4 } }));
    // The game can't say what a temper did, nor the state it left: the action is read strictly, and only its item and
    // service reach the step.
    const { body } = await p.act(0, [{ ...forge('temper'), outcome: 'took', line: 'm1', forge: { t: { m1: 99 } }, seed: 7 }]);
    expect(body.refused).toBeUndefined();
    const r = new SimRandom(body.applied[0].seed);
    const took = temperDraw(itemTemperLines(cap()), 4, r.next(), r.next());
    expect(headOf((await p.load()).save).forge).toEqual(took ? withTemper({ t: { m0: 4 } }, took.key) : { t: { m0: 4 } });
    for (const act of ['god', 'look', 'claim', 'brick', undefined]) {
      const bad = await p.act(body.version, [{ kind: 'forge', cls: CLS, item: 'forge-cap', ...(act && { act }) }]);
      expect([bad.status, bad.body.error]).toEqual([400, 'bad_action']);
    }
  });

  it('rolls nothing again for a save put back: the same try is its first answer, another from before is refused and handed the save its last try left', async () => {
    // HOR-7206's save-and-load: the Hellforge tried, its fate not wanted, the try sent again from the save before it.
    const p = await player(wearing({ t: { m0: 6, m2: 4 } }));
    const tried = await p.act(0, [forge('hellforge')]);
    const after = (await p.load()).save;
    // The same try again (as a lost answer's is, HOR-7487): its first answer, the same seed and so the same fate, nothing
    // applied or rolled again.
    const again = await p.act(0, [forge('hellforge')]);
    expect(again.body).toMatchObject({ again: true, applied: tried.body.applied, version: tried.body.version });
    expect((await p.load()).save).toEqual(after);
    // Any other try from before: refused, and handed the save its last try left.
    const other = await p.act(0, [forge('temper')]);
    expect(other.body.refused).toEqual({ at: 0, error: 'stale' });
    expect(other.body.applied).toEqual([]);
    expect(other.body.save).toEqual(after);
    expect((await p.load()).version).toBe(tried.body.version);
    // Every try a seed of its own: two tempers in a row never draw alike.
    const q = await player(wearing(undefined, 20));
    const two = await q.act(0, [forge('temper'), forge('temper')]);
    expect(new Set(two.body.applied.map((a) => a.seed)).size).toBe(2);
  });

  it('undoes the temper that just took for 3 essences, nothing rolled, once: the server keeps which line it was (HOR-7782)', async () => {
    const p = await player(wearing());
    const first = await p.act(0, [forge('temper')]);
    expect(first.body.refused).toBeUndefined();
    let { save } = await p.load();
    const line = Object.keys(headOf(save).forge.t)[0];
    // The line it raised is the server's to keep, on the item beside its Forge state.
    expect(headOf(save).forgeLast).toBe(line);
    const undo = await p.act(first.body.version, [forge('undo')]);
    expect(undo.body.refused).toBeUndefined();
    ({ save } = await p.load());
    expect(headOf(save).forge).toBeUndefined();
    expect(headOf(save).forgeLast).toBeUndefined();
    expect(terrorIn(save)).toBe(20 - 1 - 3);
    // Once a temper: a second Undo, from this device or any other, is refused and spends nothing.
    const again = await p.act(undo.body.version, [forge('undo')]);
    expect(again.body.refused).toEqual({ at: 0, error: 'forge:no_undo' });
    expect(terrorIn(again.body.save!)).toBe(16);
    // A save put back to before the Undo can't send it again: stale, and handed the save as the server holds it.
    const back = await p.act(first.body.version, [forge('clean')]);
    expect(back.body.refused).toEqual({ at: 0, error: 'stale' });
    // Not after a Clean: the mark goes with any try.
    const q = await player(wearing());
    const t1 = await q.act(0, [forge('temper')]);
    const cleaned = await q.act(t1.body.version, [forge('clean')]);
    expect(cleaned.body.refused).toBeUndefined();
    expect((await q.act(cleaned.body.version, [forge('undo')])).body.refused).toEqual({ at: 0, error: 'forge:no_undo' });
  });

  it('pays the essences a trimmed item is owed (HOR-7782): a version 18 save migrated on the server gets its 12 once', async () => {
    // A version 18 save: her 3-line cap at 10 tempers, past its new cap of 6, no essences.
    const p = await player((save) => {
      wearing({ t: { m0: 10 } }, 0)(save);
      save.inventoryByClass[CLS] = [];
      save.version = 18;
    });
    const loaded = await p.load();
    expect(loaded.save.version).toBeGreaterThanOrEqual(19);
    expect(headOf(loaded.save).forge).toEqual({ t: { m0: 6 } });
    expect(headOf(loaded.save).forgeOwed).toBe(12);
    const paid = await p.act(loaded.version, [{ kind: 'forgeRefund', cls: CLS }]);
    expect(paid.body.refused).toBeUndefined();
    let { save } = await p.load();
    expect(terrorIn(save)).toBe(12);
    expect(headOf(save).forgeOwed).toBeUndefined();
    // The game's copy, the same action with the server's seed and stamp: the same save.
    const copy = structuredClone(loaded.save);
    const followed = commit(copy, { kind: 'forgeRefund', cls: CLS, ...paid.body.applied[0] });
    expect(followed.ok && followed.done.count).toBe(12);
    expect(await saveHash(copy)).toBe(paid.body.hash);
    // Once: a second pays nothing, refused with the save as it is; another load pays nothing either.
    const again = await p.act(paid.body.version, [{ kind: 'forgeRefund', cls: CLS }]);
    expect(again.body.refused).toEqual({ at: 0, error: 'nothing' });
    ({ save } = await p.load());
    expect(terrorIn(save)).toBe(12);
    expect(headOf(save).forge).toEqual({ t: { m0: 6 } });
  });

  it("tempers her mercenary's worn gear, his doll taking it on", async () => {
    const dress = (save: Save) => {
      save.mercs = { [CLS]: { active: 'rogue', hired: { rogue: { name: 0, level: 10, worn: { head: cap() } } } } };
      save.essences = [essences(5)];
    };
    const p = await player(dress);
    const before = (await p.load()).save;
    const { body } = await p.act(0, [forge('temper')]);
    expect(body.refused).toBeUndefined();
    const { save } = await p.load();
    expect(save.mercs[CLS].hired.rogue.worn.head.forge.t).toBeDefined();
    const copy = structuredClone(before);
    const followed = commit(copy, { ...forge('temper'), ...body.applied[0] });
    expect(followed.ok && followed.done.gear).toEqual([{ cls: CLS, owner: 'rogue' }]);
    expect(await saveHash(copy)).toBe(body.hash);
  });
});

describe("the game's copy at the Forge", () => {
  /** A tab of the game on `p`'s account, its copy loaded. */
  async function tab(p: Awaited<ReturnType<typeof player>>) {
    const transport = {
      async call(method: string, path: string, body?: unknown) {
        const answer = await p.server.call(method, path, { headers: { authorization: `Bearer ${p.token}`, 'x-d2s-build': 'dev' }, ...(body !== undefined && { body }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, any> };
      },
    };
    const client = new OnlineClient(transport);
    const { body } = await client.load('softcore');
    const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
    return { sync: new OnlineSync(client, 'softcore', body.save, body.version, hooks), save: body.save, hooks, client };
  }

  it("waits for the server's seed for a temper, then makes what the server made, never rolling its own", async () => {
    const p = await player(wearing());
    const a = await tab(p);
    let result: Result | null = null;
    const press = () => {
      result = a.sync.act(forge('temper'), {}, press);
    };
    press();
    // Nothing on the copy yet, and nothing else taken while it waits.
    expect(result!).toMatchObject({ ok: false, error: 'pending' });
    expect(a.sync.rolling).toBe(true);
    expect(headOf(a.save).forge).toBeUndefined();
    expect(a.sync.act({ kind: 'lootFilter', filter: {} })).toMatchObject({ ok: false, error: 'pending' });
    await a.sync.flush();
    expect(a.sync.rolling).toBe(false);
    expect(result!).toMatchObject({ ok: true, done: { forge: { outcome: 'took' } } });
    const held = await a.client.load('softcore');
    expect(headOf(a.save).forge).toEqual(headOf(held.body.save).forge);
    expect(await saveHash(a.save)).toBe(held.body.hash);
  });

  it('cleans at once, the server checking it as it checks a move', async () => {
    const p = await player(wearing({ t: { m0: 4 } }));
    const a = await tab(p);
    const cleaned = a.sync.act(forge('clean'));
    expect(cleaned).toMatchObject({ ok: true, done: { forge: { outcome: 'cleaned' } } });
    expect(headOf(a.save).forge).toBeUndefined();
    await a.sync.flush();
    const held = await a.client.load('softcore');
    expect(headOf(held.body.save).forge).toBeUndefined();
    expect(await saveHash(a.save)).toBe(held.body.hash);
  });

  it("a second tab's try from behind gets the first tab's outcome, never a roll of its own", async () => {
    const p = await player(wearing({ t: { m0: 6, m2: 4 } }));
    const a = await tab(p);
    const b = await tab(p);
    const c = await tab(p);
    const press = (t: typeof a, service: string) => {
      const again = () => void t.sync.act(forge(service), {}, again);
      again();
      return t.sync.flush();
    };
    await press(a, 'hellforge');
    // The same try from the same save: answered as the first tab's (HOR-7487), the same fate.
    await press(b, 'hellforge');
    expect(b.hooks.reset).not.toHaveBeenCalled();
    expect(headOf(b.save).forge).toEqual(headOf(a.save).forge);
    expect(headOf(b.save).forge.hf).toBe(1);
    // Anything else from behind: reset to the server's save, the first tab's outcome kept.
    c.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    await c.sync.flush();
    expect(c.hooks.reset).toHaveBeenCalledWith('stale');
    expect(headOf(c.save).forge).toEqual(headOf(a.save).forge);
  });
});

describe('the rows a Forge try writes (HOR-8536)', () => {
  afterEach(() => void (FakeStorage.listen = null));

  it('a woken object: one row for the save (the seeds\' mark in it), one for the spend, no index; never a seed twice', async () => {
    const p = await player(wearing(undefined, 400));
    const [name, held] = [...p.server.accounts.objects.entries()].find(([n]) => n.endsWith(':softcore'))!;
    const store = held.storage;
    const wake = () => void (held.object = new AccountObject({ storage: store, id: { name, toString: () => name } } as unknown as DurableObjectState, p.server.env));
    let version = 0;
    // The first try makes the seeds' row; each after it meets an object woken afresh (Cloudflare evicts one 10 s idle).
    const first = await p.act(version, [forge('temper')]);
    version = first.body.version;
    const seeds = new Set(first.body.applied.map((a) => a.seed));
    const written: { query: string; rows: number }[] = [];
    FakeStorage.listen = (storage, query, _bindings, rows) => void (storage === store && rows > 0 && written.push({ query, rows }));
    for (let i = 0; i < 6; i++) {
      wake();
      written.length = 0;
      const { body } = await p.act(version, [forge(i % 2 ? 'clean' : 'temper')]);
      if (body.refused) break;
      version = body.version;
      for (const a of body.applied) {
        expect(seeds.has(a.seed)).toBe(false);
        seeds.add(a.seed);
      }
      // The save's row and the spend's: the seeds' table untouched, no index row (before: 4, the seeds' mark and forge_spends_at).
      expect(written.filter((w) => /seeds/.test(w.query) && !/UPDATE save/.test(w.query))).toEqual([]);
      expect(written.reduce((n, w) => n + w.rows, 0)).toBeLessThanOrEqual(2);
      p.server.advance(1000);
    }
    expect(seeds.size).toBeGreaterThan(3);
    expect(store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'forge_spends_at'").all()).toEqual([]);
  });

  it('a refused try after a wake keeps the seeds row\'s mark: no seed is handed out twice', async () => {
    const p = await player(wearing(undefined, 400));
    const [name, held] = [...p.server.accounts.objects.entries()].find(([n]) => n.endsWith(':softcore'))!;
    const wake = () => void (held.object = new AccountObject({ storage: held.storage, id: { name, toString: () => name } } as unknown as DurableObjectState, p.server.env));
    const a = await p.act(0, [forge('temper')]);
    wake();
    // Refused after its seed was taken (a unique isn't tempered): nothing applied, so no save is written to keep the mark.
    const bad = await p.act(a.body.version, [forge('temper', 'no-such-item')]);
    expect(bad.body.refused).toBeDefined();
    wake();
    const b = await p.act(a.body.version, [forge('temper')]);
    expect(b.body.refused).toBeUndefined();
    expect(b.body.applied[0].seed).not.toBe(a.body.applied[0].seed);
  });

  it('prunes spends past the time kept from the oldest, reading a few rows, never the table', async () => {
    const p = await player(wearing(undefined, 400));
    const held = [...p.server.accounts.objects.entries()].find(([n]) => n.endsWith(':softcore'))![1];
    let version = (await p.act(0, [forge('temper')])).body.version;
    const db = held.storage.db;
    // 20 old spends before it, as rows go in: in time order.
    db.prepare('DELETE FROM forge_spends').run();
    const old = p.server.now - LOGS_KEPT_MS - 60_000;
    for (let i = 0; i < 20; i++) db.prepare("INSERT INTO forge_spends (at, cls, item, spent) VALUES (?, 'sorceress', 'forge-cap', 1)").run(old + i);
    const count = () => (db.prepare('SELECT COUNT(*) AS n FROM forge_spends').get() as { n: number }).n;
    const tries: number[] = [];
    for (let i = 0; i < 4; i++) {
      const { body } = await p.act(version, [forge(i % 2 ? 'clean' : 'temper')]);
      if (body.refused) break;
      version = body.version;
      tries.push(count());
    }
    // Each try prunes up to FORGE_PRUNE of the old ones and writes its own: 20 - 8 + 1, then the rest gone.
    expect(tries[0]).toBe(20 - FORGE_PRUNE + 1);
    expect(tries.at(-1)).toBe(tries.length);
  });
});
