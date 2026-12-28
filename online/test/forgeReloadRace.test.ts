// HOR-9155: at Charsi's Forge on 20261205.2, the save loaded again from the server (differs) in bursts of 7 to 36, each
// ended by a `stale` (two players, 5 Dec): buttons lagged, tempers landed late or twice, essences dropped without a click
// and an Undo came undone. The sync loaded the server's save again while a call was out, and sent calls while that load
// was out: the server took a temper before the load, the load's save held it, and the temper's answer then put it on the
// copy a second time (another differs, another load, and so on while the player kept pressing); an Undo pressed meanwhile
// was dropped as the load's save was put over the copy; and a load the server read before a call came back after that
// call's answer, its older save and version put over the copy, so the next call went from behind (`stale`). Now the load
// waits for the call out, no call goes while it's out, and what the player pressed meanwhile goes on the server's save;
// a call out refused meanwhile (a 429) leaves its reload to the load already waiting for it, never the two on each other.
// Run in Node on fakes.ts, the game's copy following through its sync, the calls reaching the server when the test says.
import { describe, expect, it } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
type Answer = { status: number | null; body: Record<string, any> };
interface Sync {
  act(body: Body, env?: unknown, again?: () => void): Result;
  flush(): Promise<void>;
  rolling: boolean;
  busy: boolean;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = { items: '../../src/game/items.ts', sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts' };
const { makeEssence, TERROR_ESSENCE } = (await import(game.items)) as { makeEssence(level: number, count: number, base?: string): Save; TERROR_ESSENCE: string };
const { OnlineSync } = (await import(game.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(game.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> } };

const CLS = 'sorceress';
/** A rare Cap with three lines a temper raises, worn. */
const cap = (): Save => ({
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
});
const forge = (act: string): Body => ({ kind: 'forge', cls: CLS, item: 'forge-cap', act });
const headOf = (save: Save): Save => save.equippedByClass?.[CLS]?.head;
/** The tempers on her cap (a temper that missed adds none; each try spends one essence). */
const tempers = (save: Save) => Object.values((headOf(save).forge?.t ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0);
const terrorIn = (save: Save) => ((save.essences ?? []) as Save[]).filter((it) => it.base === TERROR_ESSENCE).reduce((sum, it) => sum + (it.count ?? 1), 0);
const turn = () => new Promise((done) => setTimeout(done, 0));

/** A promise and the hand that settles it. */
function later() {
  let open!: () => void;
  const promise = new Promise<void>((done) => (open = done));
  return { promise, open };
}

/**
 * Her cap worn and 20 Burning Essences of Terror on an online save at version 0, and a tab of the game on it whose calls
 * reach the server as the test lets them: a load held on its way there (`gates.load`) or back (`gates.loadBack`), and an action's answer held
 * on its way back (`gates.act`), as the Worker's hops can deliver two calls in flight in either order.
 */
async function forgeTab() {
  const server = testServer();
  const { body } = await signIn(server, 'race@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const headers = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const fresh = ((await (await server.call('GET', '/v1/save/softcore', { headers })).json()) as { save: Save }).save;
  fresh.equippedByClass = { ...fresh.equippedByClass, [CLS]: { head: cap() } };
  fresh.essences = [{ ...makeEssence(40, 20, TERROR_ESSENCE), id: 'terror-0-3' }];
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const gates = { refuse: null as number | null, load: null as Promise<void> | null, loadBack: null as Promise<void> | null, act: null as Promise<void> | null, loadAsked: later() };
  const calls: string[] = [];
  /** A load and an action out together, as the client sent them: each one noted. */
  const out = { load: 0, act: 0 };
  const together: string[] = [];
  const transport = {
    async call(method: string, path: string, sent?: unknown): Promise<Answer> {
      const isLoad = method === 'GET' && path === '/v1/save/softcore';
      const isAct = path === '/v1/save/softcore/actions';
      if ((isLoad && out.act) || (isAct && out.load)) together.push(isLoad ? 'load while an action was out' : 'action while a load was out');
      if (isLoad) out.load++;
      if (isAct) out.act++;
      try {
        return await reach(method, path, sent, isLoad, isAct);
      } finally {
        if (isLoad) out.load--;
        if (isAct) out.act--;
      }
    },
  };
  /** The call at the server, as the gates let it: a load held on its way there, an action's answer on its way back. */
  async function reach(method: string, path: string, sent: unknown, isLoad: boolean, isAct: boolean): Promise<Answer> {
    // The next action turned away before the server (a rate limit's 429), its answer a little late.
    if (isAct && gates.refuse) {
      const status = gates.refuse;
      gates.refuse = null;
      calls.push('refused');
      await new Promise((done) => setTimeout(done, 30));
      return { status, body: { error: 'limited', message: 'Too many requests' } };
    }
    if (isLoad && gates.load) {
      gates.loadAsked.open();
      await gates.load;
    }
    // An action that reaches the server while a load is held there: its answer comes back once the test says.
    const held = isAct && gates.load ? gates.act : null;
    calls.push(isLoad ? 'load' : isAct ? `act ${(sent as { actions: Body[] }).actions.map((a) => a.act ?? a.kind).join('+')}` : path);
    const answer = await server.call(method, path, { headers, ...(sent !== undefined && { body: sent }) });
    const read = { status: answer.status, body: (await answer.json()) as Record<string, any> };
    if (held) await held;
    // A load the server has read, its answer held on its way back.
    if (isLoad && gates.loadBack) {
      gates.loadAsked.open();
      await gates.loadBack;
    }
    return read;
  }
  const client = new OnlineClient(transport);
  const loaded = await client.load('softcore');
  const resets: string[] = [];
  const hooks = { reset: (why: string) => resets.push(why), changed() {}, trouble() {} };
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks);
  /** A temper as the Forge presses it: once, then again with the server's seed (Game.ts forgeByAction). */
  const temper = () => {
    const results: Result[] = [];
    const attempt = () => void results.push(sync.act(forge('temper'), {}, attempt));
    attempt();
    return results;
  };
  /** Tempers till one takes (a temper can miss, as the server's seed says): how many tries it took. */
  const temperTook = async () => {
    for (let tries = 1; tries <= 20; tries++) {
      const before = tempers(loaded.body.save);
      temper();
      await settle();
      if (tempers(loaded.body.save) > before) return tries;
    }
    throw new Error('no temper took in 20 tries');
  };
  /** Everything waiting sent and answered, a load the sync asked for among it. */
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      await sync.flush();
      await turn();
      await new Promise((done) => setTimeout(done, 5));
    }
  };
  return { sync, save: loaded.body.save, client, gates, resets, calls, together, temper, temperTook, settle };
}

describe('the save loaded again while the Forge tempers (HOR-9155)', () => {
  it('a temper pressed while the load is out goes on the server once and on the copy once: no second differs, no stale', async () => {
    const t = await forgeTab();
    t.temper();
    await t.settle();
    expect(terrorIn(t.save)).toBe(19);
    // The copy differs from the server's save once (whatever made it: here a gold piece the server never gave).
    t.save.gold = (t.save.gold ?? 0) + 1;
    // A move, checked as it's answered: the copy differs, and the server's save is asked for. It's held on its way.
    const load = later();
    t.gates.load = load.promise;
    t.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    void t.sync.flush();
    await t.gates.loadAsked.promise;
    const answer = later();
    t.gates.act = answer.promise;
    // The player tempers again while it's out.
    t.temper();
    for (let i = 0; i < 5; i++) await turn();
    // The load reaches the server, and its save comes back first.
    t.gates.load = null;
    load.open();
    await new Promise((done) => setTimeout(done, 20));
    answer.open();
    await t.settle();
    const server = (await t.client.load('softcore')).body;
    // Loaded again once, for the gold: never for the temper.
    expect(t.resets).toEqual(['differs']);
    // Two tries, each spent once on the server and once on the copy.
    expect(terrorIn(server.save)).toBe(18);
    expect(terrorIn(t.save)).toBe(18);
    expect(tempers(t.save)).toBe(tempers(server.save));
    expect(await saveHash(t.save)).toBe(server.hash);
    expect(t.together).toEqual([]);
  });

  it('an Undo pressed while the load is out is sent once it has come, not dropped', async () => {
    const t = await forgeTab();
    const tries = await t.temperTook();
    expect(tempers(t.save)).toBe(1);
    t.save.gold = (t.save.gold ?? 0) + 1;
    const load = later();
    t.gates.load = load.promise;
    t.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    void t.sync.flush();
    await t.gates.loadAsked.promise;
    // Undo, a move: on the copy at once, as the player sees it.
    expect(t.sync.act(forge('undo'))).toMatchObject({ ok: true, done: { forge: { outcome: 'undone' } } });
    t.gates.load = null;
    load.open();
    await t.settle();
    const server = (await t.client.load('softcore')).body;
    expect(t.resets).toEqual(['differs']);
    // The server took it: the temper off, its 3 essences spent.
    expect(tempers(server.save)).toBe(0);
    expect(terrorIn(server.save)).toBe(20 - tries - 3);
    expect(tempers(t.save)).toBe(0);
    expect(await saveHash(t.save)).toBe(server.hash);
    expect(t.together).toEqual([]);
  });

  it("a load the server read before a call never puts its older save over that call's answer", async () => {
    const t = await forgeTab();
    t.temper();
    await t.settle();
    t.save.gold = (t.save.gold ?? 0) + 1;
    // The copy found differing: the server reads its save for the load, and the answer is slow on its way back.
    const back = later();
    t.gates.loadBack = back.promise;
    t.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    void t.sync.flush();
    await t.gates.loadAsked.promise;
    // The player tempers meanwhile.
    t.temper();
    await new Promise((done) => setTimeout(done, 20));
    t.gates.loadBack = null;
    back.open();
    await t.settle();
    // And tempers on, from the version the copy holds.
    t.temper();
    await t.settle();
    const server = (await t.client.load('softcore')).body;
    // Loaded again once, for the gold: never a call from behind (`stale`).
    expect(t.resets).toEqual(['differs']);
    // Three tries, each spent once.
    expect(terrorIn(server.save)).toBe(17);
    expect(terrorIn(t.save)).toBe(17);
    expect(tempers(t.save)).toBe(tempers(server.save));
    expect(await saveHash(t.save)).toBe(server.hash);
    expect(t.together).toEqual([]);
  });

  it('a call out refused while the load waits for it never leaves the two waiting on each other', async () => {
    const t = await forgeTab();
    t.temper();
    await t.settle();
    t.save.gold = (t.save.gold ?? 0) + 1;
    t.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    await t.sync.flush();
    // Its answer's check finds the copy differing as the next move goes; that one's refused (no save in the answer), so
    // its own reload is asked while the first waits for it.
    t.gates.refuse = 429;
    t.sync.act({ kind: 'lootFilter', filter: { magic: 'sell', rare: 'sell' } });
    void t.sync.flush();
    await t.settle();
    expect(t.calls).toContain('refused');
    expect(t.sync.busy).toBe(false);
    // The press after it goes as any.
    t.temper();
    await t.settle();
    const server = (await t.client.load('softcore')).body;
    expect(terrorIn(server.save)).toBe(18);
    expect(terrorIn(t.save)).toBe(18);
    expect(tempers(t.save)).toBe(tempers(server.save));
    expect(await saveHash(t.save)).toBe(server.hash);
  });
});
