// The game's copy of an online save against the server (HOR-7088, src/game/online/sync.ts): moves at once and sent
// together, a roll waiting for the server's seed and then the same item with the same id, two tabs on one account,
// and an old build. The game's client talks to the Worker's own handler, on fakes.ts.
import { describe, expect, it, vi } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { dropSessions, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
interface Sync {
  version: number;
  busy: boolean;
  act(body: Body, env?: unknown, again?: () => void): Result;
  flush(): Promise<void>;
  redrafts: Record<string, any>;
  replace(save: Save, version: number, why: string, keep?: boolean): void;
}
interface Transport {
  call(method: string, path: string, body?: unknown): Promise<{ status: number | null; body: Record<string, any> }>;
}

// The game's own client, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: Transport) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> } };

const CLS = 'sorceress';
const fixtures = { scenarios: '../../tests/saveScenarios.ts', random: '../../tests/random.ts' };
const { CLS: DRAFTER, SCENARIOS } = (await import(fixtures.scenarios)) as { CLS: string; SCENARIOS: { name: string; save(): Save }[] };
const { seedRandom } = (await import(fixtures.random)) as { seedRandom(seed: number): void };

/** A tab of the game signed in to `server`'s account `address`, its copy loaded, its hooks counted. */
async function tab(server: ReturnType<typeof testServer>, token: string, build = 'dev') {
  const transport: Transport = {
    async call(method, path, body) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': build }, ...(body !== undefined && { body }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  };
  const client = new OnlineClient(transport);
  const { body } = await client.load('softcore');
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, 'softcore', body.save, body.version, hooks);
  return { sync, save: body.save, hooks, client, transport };
}

/** A player with gold, and a tab. */
async function player(gold = 1_000_000) {
  const server = testServer();
  const { body } = await signIn(server, 'tabs@example.com', { session: 'bearer' });
  const token = body.session.token!;
  await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { authorization: `Bearer ${token}`, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold } });
  return { server, token, a: await tab(server, token) };
}

/** Flushed till nothing waits (a roll behind another goes once that one's in, HOR-8018). */
async function settle(sync: Sync) {
  for (let i = 0; i < 10 && sync.busy; i++) await sync.flush();
  expect(sync.busy).toBe(false);
}

/** A screen's press as Game.act sends it: the handler acts, and runs again where the sync asks it to. */
function press(sync: Sync, body: Body) {
  const results: Result[] = [];
  const handler = () => {
    results.push(sync.act(body, {}, handler));
  };
  handler();
  return results;
}

/** A roll through the sync as a screen does it: 'pending', then its handler run again once the seed is in. */
async function roll(sync: Sync, body: Body): Promise<Result> {
  let result: Result | null = null;
  const handler = () => {
    result = sync.act(body, {}, handler);
  };
  handler();
  expect(result!).toEqual({ ok: false, save: expect.anything(), error: 'pending' });
  await sync.flush();
  return result!;
}

describe("the game's copy of an online save", () => {
  it("rolls Charsi's stock by the server's seed: the copy makes the same items with the same ids", async () => {
    const { server, token, a } = await player();
    const shown = await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false });
    expect(shown.ok).toBe(true);
    const held = await a.client.load('softcore');
    expect(held.body.save.stockByClass[CLS]).toEqual(a.save.stockByClass[CLS]);
    expect(await saveHash(a.save)).toBe(held.body.hash);
    // A gamble too: the same item.
    const offer = a.save.gambleByClass[CLS][0].id;
    const gambled = await roll(a.sync, { kind: 'gamble', cls: CLS, item: offer });
    expect(gambled.ok).toBe(true);
    const after = await a.client.load('softcore');
    expect(await saveHash(a.save)).toBe(after.body.hash);
    expect(server && token).toBeTruthy();
  });

  it("says a roll's wait is over before its handler runs again, so a run's log marks it there (HOR-8421)", async () => {
    const { a } = await player();
    const order: string[] = [];
    (a.hooks as Record<string, unknown>).settled = () => order.push('settled');
    const body = { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false };
    let calls = 0;
    const handler = () => {
      const result = a.sync.act(body, {}, handler);
      order.push(calls++ === 0 ? `pressed ${result.ok ? 'ok' : (result as { error: string }).error}` : `again ${result.ok ? 'ok' : 'refused'}`);
    };
    handler();
    // Asked while it waits: kept behind it, run after it.
    const sell = { kind: 'collectAll', cls: CLS };
    a.sync.act(sell, {}, () => order.push('behind'));
    await a.sync.flush();
    expect(order).toEqual(['pressed pending', 'settled', 'again ok', 'behind']);
  });

  it('makes a move at once and sends the moves together', async () => {
    const { server, token, a } = await player();
    await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false });
    const item = a.save.stockByClass[CLS][0].id;
    const bought = a.sync.act({ kind: 'buyStock', cls: CLS, item });
    expect(bought.ok).toBe(true);
    const moved = a.sync.act({ kind: 'toStash', cls: CLS, item, page: 'shared1' });
    expect(moved.ok).toBe(true);
    // In the copy at once, on the server only once sent, together.
    expect(a.save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual([item]);
    const before = await a.client.load('softcore');
    expect(before.body.save.stashTabs.shared1 ?? []).toEqual([]);
    const fetches = vi.spyOn(server.env.ACCOUNTS, 'get');
    await a.sync.flush();
    expect(fetches).toHaveBeenCalledTimes(1);
    const after = await a.client.load('softcore');
    expect(after.body.version).toBe(a.sync.version);
    expect(await saveHash(a.save)).toBe(after.body.hash);
    expect(a.hooks.reset).not.toHaveBeenCalled();
    expect(token).toBeTruthy();
  });

  it("a step's refusal is the copy's own: nothing is sent", async () => {
    const { a } = await player(0);
    expect(a.sync.act({ kind: 'buyRank', id: 'strength' })).toMatchObject({ ok: false, error: 'gold' });
    expect(a.sync.busy).toBe(false);
  });

  it("two tabs can't duplicate or lose an item: the one behind is reset to the server's save", async () => {
    const { server, token, a } = await player();
    await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false });
    const item = a.save.stockByClass[CLS][0].id;
    a.sync.act({ kind: 'buyStock', cls: CLS, item });
    await a.sync.flush();
    // A second tab, loaded now: both hold the item.
    const b = await tab(server, token);
    expect(b.save.inventoryByClass[CLS].map((it: { id: string }) => it.id)).toContain(item);
    // Tab A stashes it, tab B sells it, each at once on its own copy.
    expect(a.sync.act({ kind: 'toStash', cls: CLS, item, page: 'shared1' }).ok).toBe(true);
    expect(b.sync.act({ kind: 'sell', cls: CLS, item }).ok).toBe(true);
    await a.sync.flush();
    await b.sync.flush();
    // B fell behind: its copy is the server's again, the item in the stash once, never sold.
    expect(b.hooks.reset).toHaveBeenCalledWith('stale');
    const held = (await a.client.load('softcore')).body;
    expect(await saveHash(b.save)).toBe(held.hash);
    expect(await saveHash(a.save)).toBe(held.hash);
    const everywhere = JSON.stringify(held.save).split(`"id":"${item}"`).length - 1;
    expect(everywhere).toBe(1);
    expect(held.save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual([item]);
  });

  it("a roll's answer lost on the way (HOR-7487): sent again as it was, answered as the first time, the same item once", async () => {
    const { token, a } = await player();
    await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: true, akara: false });
    const offer = a.save.gambleByClass[CLS][0].id;
    // The gamble reaches the server, which rolls it; its answer is lost.
    const real = a.transport.call.bind(a.transport);
    let lose = true;
    const answers: Record<string, any>[] = [];
    a.transport.call = async (method: string, path: string, body?: unknown) => {
      const answer = await real(method, path, body);
      if (path.endsWith('/actions')) answers.push(answer.body);
      if (lose && path.endsWith('/actions')) {
        lose = false;
        return { status: null, body: {} };
      }
      return answer;
    };
    const gambled = await roll(a.sync, { kind: 'gamble', cls: CLS, item: offer });
    expect(gambled).toMatchObject({ ok: false, error: 'pending' });
    expect(a.sync.busy).toBe(true);
    await a.sync.flush();
    // Answered as the first time: the same seed, nothing rolled again.
    expect(answers[1]).toMatchObject({ again: true, version: answers[0].version, applied: answers[0].applied });
    expect(a.hooks.reset).not.toHaveBeenCalled();
    const held = (await a.client.load('softcore')).body;
    expect(held.version).toBe(a.sync.version);
    expect(await saveHash(a.save)).toBe(held.hash);
    expect(held.save.inventoryByClass[CLS]).toHaveLength(1);
    expect(token).toBeTruthy();
  });

  it('the same call again once the save has moved on is stale, and a different call on its base too: nothing applied twice', async () => {
    const { server, token, a } = await player();
    await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false });
    const item = a.save.stockByClass[CLS][0].id;
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
    const act = async (base: number, actions: unknown[]) => (await (await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base, actions } })).json()) as Record<string, any>;
    const base = a.sync.version;
    const buy = [{ kind: 'buyStock', cls: CLS, item }];
    const first = await act(base, buy);
    expect(first.applied).toHaveLength(1);
    // The same again: answered as it was, the item bought once.
    expect(await act(base, buy)).toMatchObject({ again: true, version: first.version, applied: first.applied });
    // Another call on the old base: stale.
    expect((await act(base, [{ kind: 'toStash', cls: CLS, item, page: 'shared1' }])).refused).toEqual({ at: 0, error: 'stale' });
    // The save moved on (a move), then the first call again: stale, never applied twice.
    expect((await act(first.version, [{ kind: 'toStash', cls: CLS, item, page: 'shared1' }])).applied).toHaveLength(1);
    const late = await act(base, buy);
    expect(late.refused).toEqual({ at: 0, error: 'stale' });
    expect(late.again).toBeUndefined();
    const held = (await a.client.load('softcore')).body;
    expect(JSON.stringify(held.save).split(`"id":"${item}"`).length - 1).toBe(1);
  });

  it('keeps the moves waiting when the server turns them away (a session gone, online shut), and sends them once it takes them (HOR-7484)', async () => {
    const { server, token, a } = await player();
    await roll(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false });
    const item = a.save.stockByClass[CLS][0].id;
    expect(a.sync.act({ kind: 'buyStock', cls: CLS, item }).ok).toBe(true);
    expect(a.sync.act({ kind: 'toStash', cls: CLS, item, page: 'shared1' }).ok).toBe(true);
    // Signed out elsewhere: the server says so, and applies nothing.
    const signedBackIn = dropSessions(server);
    await a.sync.flush();
    expect(a.hooks.trouble).toHaveBeenCalledWith('signedOut');
    expect(a.sync.busy).toBe(true);
    expect((await a.client.load('softcore')).body).toMatchObject({ error: 'unauthorized' });
    // Signed in again: the moves the copy shows go, and the server holds what the copy does.
    signedBackIn();
    await a.sync.flush();
    expect(a.sync.busy).toBe(false);
    const held = await a.client.load('softcore');
    expect(held.body.save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual([item]);
    expect(await saveHash(a.save)).toBe(held.body.hash);
    expect(a.hooks.reset).not.toHaveBeenCalled();
    expect(token).toBeTruthy();
  });

  describe('an action asked while a roll waits (HOR-8018)', () => {
    it('waits its turn: its handler runs again once the roll before it is in, and the copy is the server\'s', async () => {
      const { a } = await player();
      // Charsi's window opened for one hero, then for another before her stock's seed came back.
      const first = press(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false });
      const second = press(a.sync, { kind: 'shopShown', cls: 'amazon', stock: true, imbue: true, gamble: true, akara: false });
      expect(first[0]).toMatchObject({ ok: false, error: 'pending' });
      expect(second[0]).toMatchObject({ ok: false, error: 'pending' });
      await settle(a.sync);
      expect(first.at(-1)!.ok).toBe(true);
      // Dropped before: the second window never drew its stock.
      expect(second.at(-1)!.ok).toBe(true);
      const held = await a.client.load('softcore');
      expect(held.body.save.stockByClass.amazon?.length).toBeGreaterThan(0);
      expect(a.save.stockByClass.amazon).toEqual(held.body.save.stockByClass.amazon);
      expect(await saveHash(a.save)).toBe(held.body.hash);
      expect(a.hooks.reset).not.toHaveBeenCalled();
    });

    it('a press again of the roll waiting goes once, not twice (a double click)', async () => {
      const { a } = await player();
      await settle((press(a.sync, { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false }), a.sync));
      const before = a.sync.version;
      const once = press(a.sync, { kind: 'rerollGamble', cls: CLS });
      const twice = press(a.sync, { kind: 'rerollGamble', cls: CLS });
      await settle(a.sync);
      expect(once.at(-1)!.ok).toBe(true);
      // The second press's handler never ran again: one reroll applied.
      expect(twice).toHaveLength(1);
      expect(a.sync.version).toBe(before + 1);
      expect(await saveHash(a.save)).toBe((await a.client.load('softcore')).body.hash);
    });

    it("Akara's re-draft behind Cain's hand-over opens once the Book is in (HOR-7956's case, unordered); a card pressed on a hand about to change isn't taken", async () => {
      // A hero banked at Normal's Baal who read the Book of Skill: Akara's reset gives it back to Cain, whose hand-over
      // makes it a new item (a roll), and the re-draft's open (a roll too) is asked right behind it.
      seedRandom(8018);
      const save = SCENARIOS.find((f) => f.name === "a run banked as Normal's Baal fell")!.save();
      save.gold = 3_000_000;
      save.cain = { ...save.cain, quests: { ...save.cain?.quests, [DRAFTER]: { ...save.cain?.quests?.[DRAFTER], N6: '1' } } };
      const server = testServer();
      const { body } = await signIn(server, 'drafter@example.com', { session: 'bearer' });
      await server.call('GET', '/v1/save/softcore', { headers: { authorization: `Bearer ${body.session.token}` } });
      server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
      const a = await tab(server, body.session.token!);
      expect(a.sync.act({ kind: 'akaraReset', cls: DRAFTER }).ok).toBe(true);
      expect(a.sync.act({ kind: 'cainHandOver', cls: DRAFTER })).toMatchObject({ ok: false, error: 'pending' });
      const open = press(a.sync, { kind: 'redraftOpen', cls: DRAFTER, onRun: true, bound: null });
      expect(open[0]).toMatchObject({ ok: false, error: 'pending' });
      await settle(a.sync);
      expect(open.at(-1)!.ok).toBe(true);
      expect(a.sync.redrafts[DRAFTER]?.hand.length).toBeGreaterThan(0);
      expect(a.save.inventoryByClass[DRAFTER].some((item: { quest?: string }) => item.quest === 'N6')).toBe(true);
      // A card, and another pressed before the first's seed is in: the second was pressed on the hand the first changes.
      const before = a.sync.version;
      const pick = press(a.sync, { kind: 'redraftPick', cls: DRAFTER, index: 0 });
      const other = press(a.sync, { kind: 'redraftPick', cls: DRAFTER, index: 1 });
      await settle(a.sync);
      expect(pick.at(-1)!.ok).toBe(true);
      expect(other).toHaveLength(1);
      expect(a.sync.version).toBe(before + 1);
      const held = await a.client.load('softcore');
      expect(held.body.save.inventoryByClass[DRAFTER]).toEqual(a.save.inventoryByClass[DRAFTER]);
      expect(a.hooks.reset).not.toHaveBeenCalled();
    });
  });

  it("keeps the copy's seen notes over the server's save loaded again, as after every run (HOR-7969: the Dark Wanderer's hint each time)", async () => {
    const { a } = await player();
    // Seen on this page, set by the camp's screens on the copy alone (saveHash.ts SEEN_NOTES): never actions, and never
    // in a run's batch (runPatch.ts), so the server's save lacks them.
    for (const flag of ['inventoryHinted', 'waypointFound', 'betaNoted', 'keptNoted', 'wandererNamed', 'freshStartOffered']) a.save[flag] = true;
    // Akara asked the amazon in Hell here; the server holds an older ask of hers and the druid's.
    a.save.searchAsked = { amazon: 'hell' };
    // The one-hero note owed to two classes, the amazon's read here (taken out of the copy), the sorceress's still owed.
    a.save.oneHeroNote = { sorceress: true };
    const held = (await a.client.load('softcore')).body;
    const server = { ...structuredClone(held.save), searchAsked: { amazon: 'normal', druid: 'nightmare' }, oneHeroNote: { amazon: true, sorceress: true } };
    // A ranked run's end loads the server's save again (run.ts finished): the copy made it.
    a.sync.replace(server, held.version, 'run');
    for (const flag of ['inventoryHinted', 'waypointFound', 'betaNoted', 'keptNoted', 'wandererNamed', 'freshStartOffered']) expect([flag, a.save[flag]]).toEqual([flag, true]);
    expect(a.save.searchAsked).toEqual({ amazon: 'hell', druid: 'nightmare' });
    expect(a.save.oneHeroNote).toEqual({ sorceress: true });
    // Owed on the copy but taken out on the server (a Hardcore burial at the run's end): gone.
    a.save.oneHeroNote = { sorceress: true };
    a.sync.replace({ ...structuredClone(held.save), wandererNamed: undefined }, held.version, 'run');
    expect(a.save.oneHeroNote).toBeUndefined();
    expect(a.save.wandererNamed).toBe(true);
    // Read again with none of them on either side: nothing made up.
    const bare = structuredClone(held.save);
    for (const key of ['inventoryHinted', 'waypointFound', 'betaNoted', 'keptNoted', 'wandererNamed', 'freshStartOffered', 'searchAsked', 'oneHeroNote']) delete a.save[key];
    a.sync.replace(bare, held.version, 'run');
    for (const key of ['inventoryHinted', 'wandererNamed', 'searchAsked', 'oneHeroNote']) expect(key in a.save).toBe(false);
    // The rest is the server's, as before.
    expect(await saveHash(a.save)).toBe(held.hash);
  });

  it('an old build is told to reload', async () => {
    const { server, token } = await player();
    server.env.MIN_BUILD = '20261107.2';
    const old = await tab(server, token, '20261107.2');
    server.env.MIN_BUILD = '20261108.1';
    old.sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } });
    await old.sync.flush();
    expect(old.hooks.trouble).toHaveBeenCalledWith('build');
  });
});
